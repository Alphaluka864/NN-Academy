import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Check,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  FileCode2,
  FolderOpen,
  Play,
  RotateCcw,
  Save,
  Server,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { DatasetId, generateDataset } from '../../engine/mlp';
import {
  BUGGY_DEBUG_PRESET,
  BrowserComparisonBenchmark,
  PYTHON_PROGRESSION_STAGES,
  PythonExecResponse,
  PythonStagePreset,
  SavedPythonExperiment,
  evaluateExportedPythonModel,
  generatePyTorchExportFromModel,
  runBrowserComparisonBenchmark,
} from '../../engine/pythonWorkspace';
import { SimulationSnapshot } from '../../types/academy';
import { useAuth } from '../../contexts/AuthContext';
import { downloadAuthorizedArtifact, saveCloudExperiment } from '../../api/client';
import {
  ExecutionJobType,
  RuntimeProfileId,
  RuntimeProfileInfo,
  WorkerPoolStatusInfo,
  cancelExecutionJob,
  getExecutionJobResults,
  getExecutionRuntimes,
  getExecutionWorkerPool,
  streamExecutionJobEvents,
  submitAsyncExecutionJob,
} from '../../api/execution';

import {
  ExecutionEnvironmentBadge,
  NonColorStatusBadge,
} from '../ui/DesignSystem';
import { ExperimentTrackerPanel } from '../ExperimentTrackerPanel';
import { createExperimentRunApi, recordRunMetricsApi } from '../../api/experiments';

interface PythonWorkspaceViewProps {
  onSnapshotChange?: (s: SimulationSnapshot) => void;
  onActiveJobChange?: (jobId: string | null) => void;
}

interface PythonCapabilities {
  executionEnvironment: string;
  isolationDriver?: 'process-sandbox' | 'docker-container';
  pythonVersion: string;
  numpyInstalled: boolean;
  torchInstalled: boolean;
  dockerAvailable?: boolean;
  gpuAvailable?: boolean;
}

interface DatasetMountOption {
  versionId: string;
  datasetName: string;
  versionNumber: number;
  fileFormat: string;
}

type InspectorTab = 'output' | 'variables' | 'debugger' | 'export' | 'experiments';

const SAVED_EXPS_KEY = 'nna_saved_python_exps_v1';

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const PythonWorkspaceView: React.FC<PythonWorkspaceViewProps> = ({
  onSnapshotChange,
  onActiveJobChange,
}) => {
  const { firebaseUser, authFetch } = useAuth();
  const [capabilities, setCapabilities] = useState<PythonCapabilities>({
    executionEnvironment: 'SERVER PYTHON WORKER',
    pythonVersion: '3.11.2',
    numpyInstalled: false,
    torchInstalled: false,
  });

  const [runtimeProfileId, setRuntimeProfileId] = useState<RuntimeProfileId>('python_basics');
  const [jobType, setJobType] = useState<ExecutionJobType>('python_script');
  const [executionMode, setExecutionMode] = useState<'sync' | 'async'>('sync');
  const [runtimeProfiles, setRuntimeProfiles] = useState<RuntimeProfileInfo[]>([]);
  const [workerPoolStatus, setWorkerPoolStatus] = useState<WorkerPoolStatusInfo | null>(null);
  const [datasetMountOptions, setDatasetMountOptions] = useState<DatasetMountOption[]>([]);
  const [selectedDatasetVersionId, setSelectedDatasetVersionId] = useState<string>('');
  const [sseLog, setSseLog] = useState<string[]>([]);

  const [activeStageNum, setActiveStageNum] = useState<number>(1);
  const [isDebugPreset, setIsDebugPreset] = useState<boolean>(false);
  const [code, setCode] = useState<string>(PYTHON_PROGRESSION_STAGES[0].pythonCode);
  const [datasetId, setDatasetId] = useState<DatasetId>(PYTHON_PROGRESSION_STAGES[0].datasetId);
  const [sampleCount, setSampleCount] = useState<number>(80);
  const [noise, setNoise] = useState<number>(0.08);
  const [seed, setSeed] = useState<number>(42);

  const [activeTab, setActiveTab] = useState<InspectorTab>('output');
  const [varQuery, setVarQuery] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [execResult, setExecResult] = useState<PythonExecResponse | null>(null);
  const [browserBench, setBrowserBench] = useState<BrowserComparisonBenchmark | null>(null);

  const [probeX1, setProbeX1] = useState<number>(0.85);
  const [probeX2, setProbeX2] = useState<number>(-0.85);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expTitle, setExpTitle] = useState<string>('');
  const [expHypothesis, setExpHypothesis] = useState<string>('');
  const [showNumpyRef, setShowNumpyRef] = useState<boolean>(true);

  const [savedExperiments, setSavedExperiments] = useState<SavedPythonExperiment[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_EXPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors (e.g. SSR)
    }
    return [];
  });

  const refreshWorkerPool = async () => {
    try {
      const pool = await getExecutionWorkerPool(authFetch);
      setWorkerPoolStatus(pool);
    } catch {
      // keep previous worker telemetry
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (typeof fetch === 'undefined') return;
    getExecutionRuntimes(authFetch)
      .then((data) => {
        if (!cancelled && data) {
          if (data.capabilities?.pythonVersion) {
            setCapabilities(data.capabilities);
          }
          if (Array.isArray(data.profiles)) {
            setRuntimeProfiles(data.profiles);
          }
        }
      })
      .catch(() => {
        fetch('/api/v1/executions/capabilities')
          .then((r) => (r.ok ? r.json() : null))
          .then((data: PythonCapabilities | null) => {
            if (!cancelled && data && data.pythonVersion) {
              setCapabilities(data);
            }
          })
          .catch(() => {});
      });

    getExecutionWorkerPool(authFetch)
      .then((pool) => {
        if (!cancelled && pool) setWorkerPoolStatus(pool);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authFetch]);

  useEffect(() => {
    let cancelled = false;
    if (typeof fetch === 'undefined' || !firebaseUser) {
      setDatasetMountOptions([]);
      return;
    }
    authFetch('/api/v1/datasets')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (json: { datasets?: Array<{ id: string; name: string }> } | null) => {
        if (cancelled || !json?.datasets) return;
        const custom = json.datasets.filter((d) => d.id.startsWith('ds_')).slice(0, 8);
        const collected: DatasetMountOption[] = [];
        for (const ds of custom) {
          try {
            const vr = await authFetch(`/api/v1/datasets/${encodeURIComponent(ds.id)}/versions`);
            if (!vr.ok) continue;
            const vj = (await vr.json()) as {
              versions?: Array<{ id: string; versionNumber: number; fileFormat: string }>;
            };
            for (const v of (vj.versions ?? []).slice(0, 3)) {
              collected.push({
                versionId: v.id,
                datasetName: ds.name,
                versionNumber: v.versionNumber,
                fileFormat: v.fileFormat,
              });
            }
          } catch {
            // ignore inaccessible dataset versions
          }
        }
        if (!cancelled) setDatasetMountOptions(collected);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authFetch, firebaseUser]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_EXPS_KEY, JSON.stringify(savedExperiments));
    } catch {
      // ignore storage errors
    }
  }, [savedExperiments]);

  const activeStage: PythonStagePreset = useMemo(
    () => PYTHON_PROGRESSION_STAGES.find((s) => s.stage === activeStageNum) ?? PYTHON_PROGRESSION_STAGES[0],
    [activeStageNum]
  );

  // Deterministic preview of the active dataset so learners see inputs before clicking Execute
  const datasetPreview = useMemo(() => {
    const pts = generateDataset(datasetId, sampleCount, noise, seed);
    const trainCount = pts.filter((_, i) => i % 5 !== 0).length;
    const valCount = pts.length - trainCount;
    return {
      trainCount,
      valCount,
      sampleRows: pts.slice(0, 3),
    };
  }, [datasetId, sampleCount, noise, seed]);

  const codeLines = useMemo(() => code.split('\n'), [code]);

  const filteredVariables = useMemo(() => {
    const vars = execResult?.variables ?? [];
    const q = varQuery.trim().toLowerCase();
    if (!q) return vars;
    return vars.filter(
      (v) => v.name.toLowerCase().includes(q) || v.pyType.toLowerCase().includes(q)
    );
  }, [execResult, varQuery]);

  const probePrediction = useMemo(() => {
    if (!execResult?.exportedModel) return null;
    return evaluateExportedPythonModel(execResult.exportedModel, probeX1, probeX2);
  }, [execResult, probeX1, probeX2]);

  const exportedPyTorchCode = useMemo(() => {
    if (execResult?.exportedModel) {
      return generatePyTorchExportFromModel(execResult.exportedModel);
    }
    if (activeStageNum === 6) {
      return code;
    }
    return null;
  }, [execResult, activeStageNum, code]);

  useEffect(() => {
    if (!onSnapshotChange) return;
    onSnapshotChange({
      labId: 'python-lab',
      title: 'Python Engineering Workspace (Server Worker)',
      selectedComponent: isDebugPreset ? 'Exception Debug Practice' : activeStage.title,
      summaryMetrics: {
        Runtime: `Python ${capabilities.pythonVersion} (Isolated)`,
        Dataset: `${datasetId} (n=${sampleCount})`,
        LastRun: execResult
          ? execResult.exception
            ? `${execResult.exception.type} (line ${execResult.exception.line ?? '?'})`
            : `${execResult.durationMs}ms · ${execResult.variables.length} vars`
          : 'Not executed yet',
      },
      notes: activeStage.objective,
    });
  }, [
    onSnapshotChange,
    activeStage,
    isDebugPreset,
    capabilities.pythonVersion,
    datasetId,
    sampleCount,
    execResult,
  ]);

  const handleSelectStage = (stagePreset: PythonStagePreset) => {
    setActiveStageNum(stagePreset.stage);
    setIsDebugPreset(false);
    setCode(stagePreset.pythonCode);
    setDatasetId(stagePreset.datasetId);
    setExecResult(null);
    setBrowserBench(null);
    setNetworkError(null);
    setActiveTab('output');
  };

  const handleLoadBuggyPreset = () => {
    setIsDebugPreset(true);
    setCode(BUGGY_DEBUG_PRESET);
    setDatasetId('xor');
    setExecResult(null);
    setNetworkError(null);
    setActiveTab('output');
  };

  const selectedProfile = useMemo(
    () => runtimeProfiles.find((p) => p.profileId === runtimeProfileId) ?? null,
    [runtimeProfiles, runtimeProfileId]
  );

  const handleExecutePython = async () => {
    const clientJobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setActiveJobId(clientJobId);
    onActiveJobChange?.(clientJobId);
    setIsRunning(true);
    setNetworkError(null);
    setSseLog([]);

    if (executionMode === 'async') {
      try {
        const submitted = await submitAsyncExecutionJob(authFetch, {
          clientJobId,
          jobType,
          runtime: {
            profileId: runtimeProfileId,
            accelerator: runtimeProfileId === 'pytorch_gpu' ? 'gpu' : 'cpu',
          },
          inputs: selectedDatasetVersionId
            ? { datasetVersionId: selectedDatasetVersionId }
            : undefined,
          reproducibility: { randomSeed: seed },
          code,
          datasetId,
          sampleCount,
          noise,
          seed,
        });
        const realJobId = submitted.job.jobId;
        setActiveJobId(realJobId);
        onActiveJobChange?.(realJobId);
        setSseLog([`QUEUED · ${realJobId}`]);

        let settled = false;
        const finishAsync = async () => {
          if (settled) return;
          settled = true;
          try {
            const bundle = await getExecutionJobResults(authFetch, realJobId);
            const rawResult = (bundle.result ?? {}) as Partial<PythonExecResponse>;
            const collectedArtifacts = (bundle.artifacts ?? []).map((a) => ({
              id: typeof a.id === 'string' ? a.id : null,
              filename: String(a.filename ?? 'artifact.json'),
              kind: String(a.kind ?? 'report'),
              mimeType: String(a.mimeType ?? 'application/json'),
              sizeBytes: Number(a.sizeBytes ?? 0),
              sha256: String(a.sha256 ?? ''),
            }));
            const composed: PythonExecResponse = {
              jobId: bundle.job.jobId,
              jobType: bundle.job.jobType,
              runtimeProfileId: bundle.job.runtimeProfileId,
              runtimeImageDigest: bundle.job.runtimeImageDigest,
              datasetVersionId: bundle.job.datasetVersionId,
              lifecycleState: bundle.job.state as PythonExecResponse['lifecycleState'],
              reproducibility: bundle.job.reproducibility as PythonExecResponse['reproducibility'],
              executionMetrics: bundle.job.executionMetrics,
              collectedArtifacts,
              executionEnvironment:
                rawResult.executionEnvironment ?? capabilities.executionEnvironment,
              pythonVersion: rawResult.pythonVersion ?? capabilities.pythonVersion,
              numpyInstalled: rawResult.numpyInstalled ?? capabilities.numpyInstalled,
              torchInstalled: rawResult.torchInstalled ?? capabilities.torchInstalled,
              durationMs: rawResult.durationMs ?? bundle.job.durationMs ?? 0,
              startupMs: rawResult.startupMs,
              executionMs: rawResult.executionMs,
              peakMemoryKb: rawResult.peakMemoryKb,
              outputBytes: rawResult.outputBytes,
              stdout: rawResult.stdout ?? '',
              stderr: rawResult.stderr ?? '',
              variables: rawResult.variables ?? [],
              plotHistory: rawResult.plotHistory ?? [],
              exportedModel: rawResult.exportedModel ?? null,
              profileSummary: rawResult.profileSummary ?? null,
              exception: rawResult.exception ?? null,
            };
            setExecResult(composed);
            if (composed.exception) setActiveTab('debugger');
            else if (activeTab === 'debugger') setActiveTab('output');
          } catch (err: unknown) {
            setNetworkError(err instanceof Error ? err.message : 'Unable to fetch async job result.');
          } finally {
            setIsRunning(false);
            setActiveJobId(null);
            void refreshWorkerPool();
          }
        };

        const unsub = streamExecutionJobEvents(
          realJobId,
          (evt) => {
            setSseLog((prev) => [...prev.slice(-6), `${evt.event} (${evt.state})`]);
            if (
              ['COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED', 'REJECTED'].includes(
                evt.state
              )
            ) {
              unsub();
              void finishAsync();
            }
          },
          () => {
            unsub();
            void finishAsync();
          }
        );
      } catch (err: unknown) {
        setNetworkError(err instanceof Error ? err.message : 'Unable to submit async Python job.');
        setIsRunning(false);
        setActiveJobId(null);
        void refreshWorkerPool();
      }
      return;
    }

    try {
      const resp = await authFetch('/api/v1/executions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientJobId,
          jobType,
          runtime: {
            profileId: runtimeProfileId,
            accelerator: runtimeProfileId === 'pytorch_gpu' ? 'gpu' : 'cpu',
          },
          inputs: selectedDatasetVersionId
            ? { datasetVersionId: selectedDatasetVersionId }
            : undefined,
          reproducibility: { randomSeed: seed },
          code,
          datasetId,
          sampleCount,
          noise,
          seed,
        }),
      });
      const json = (await resp.json()) as PythonExecResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || `Server error (${resp.status})`);
      }
      setExecResult(json);
      if (json.jobId) {
        onActiveJobChange?.(json.jobId);
      }
      if (json.exception) {
        setActiveTab('debugger');
      } else if (activeTab === 'debugger') {
        setActiveTab('output');
      }
    } catch (err: unknown) {
      setNetworkError(err instanceof Error ? err.message : 'Unable to reach Python worker.');
    } finally {
      setIsRunning(false);
      setActiveJobId(null);
      void refreshWorkerPool();
    }
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    try {
      if (executionMode === 'async') {
        await cancelExecutionJob(authFetch, activeJobId);
      } else {
        await authFetch(`/api/v1/executions/${encodeURIComponent(activeJobId)}/cancel`, {
          method: 'POST',
        });
      }
    } catch {
      // cancellation response handled by active stream/fetch
    }
  };

  const handleRunBrowserBenchmark = () => {
    const bench = runBrowserComparisonBenchmark(datasetId, sampleCount, noise, 8, 50);
    setBrowserBench(bench);
    setActiveTab('output');
  };

  const handleSaveExperiment = () => {
    const lastPt =
      execResult && execResult.plotHistory.length > 0
        ? execResult.plotHistory[execResult.plotHistory.length - 1]
        : null;
    const label =
      expTitle.trim() ||
      (isDebugPreset ? 'Debug Session' : activeStage.shortTitle) + ` · ${datasetId}`;
    const hasExistingSimilar = savedExperiments.some(
      (e) => e.stageNumber === activeStageNum && e.datasetId === datasetId
    );
    const status: SavedPythonExperiment['experimentStatus'] = execResult?.exception
      ? 'FAILED'
      : hasExistingSimilar
        ? 'REPEATED'
        : 'ORIGINAL';
    const entry: SavedPythonExperiment = {
      id: `pyexp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      experimentStatus: status,
      title: label,
      stageNumber: activeStageNum,
      datasetId,
      datasetVersion: `nna-synth-v1:${datasetId}:n=${sampleCount}:noise=${noise.toFixed(2)}`,
      seed,
      pythonVersion: execResult?.pythonVersion ?? capabilities.pythonVersion,
      jobId: execResult?.jobId ?? null,
      correlationId: execResult?.correlationId ?? null,
      hypothesis: expHypothesis.trim() || activeStage.objective,
      observations: execResult?.exception
        ? `${execResult.exception.type}: ${execResult.exception.message}`
        : lastPt?.valAcc !== null && lastPt?.valAcc !== undefined
          ? `Measured Val Acc ${(lastPt.valAcc * 100).toFixed(1)}% in ${execResult?.durationMs.toFixed(2) ?? 0}ms`
          : `Executed cleanly in ${execResult?.durationMs.toFixed(2) ?? 0}ms`,
      durationMs: execResult?.durationMs ?? 0,
      valAcc: lastPt?.valAcc ?? null,
      finalLoss: lastPt?.trainLoss ?? null,
      executionEnvironment:
        execResult?.executionEnvironment ?? `SERVER PYTHON ${capabilities.pythonVersion} WORKER`,
      code,
      exportedModel: execResult?.exportedModel ?? null,
      createdAt: new Date().toISOString(),
    };
    setSavedExperiments((prev) => [entry, ...prev].slice(0, 30));
    if (firebaseUser) {
      void saveCloudExperiment(authFetch, {
        labId: 'python-lab',
        title: entry.title,
        objective: activeStage.objective,
        hypothesis: entry.hypothesis ?? '',
        datasetId: entry.datasetId,
        datasetVersion: entry.datasetVersion ?? '1.0.0',
        codeSnapshot: entry.code,
        seed: entry.seed ?? 42,
        runtimeEnvironment: entry.executionEnvironment,
        results: {
          durationMs: entry.durationMs,
          valAcc: entry.valAcc,
          finalLoss: entry.finalLoss,
          jobId: entry.jobId,
          checkpointArtifactId: execResult?.checkpointArtifactId ?? null,
        },
        status: entry.experimentStatus === 'FAILED' ? 'FAILED' : 'COMPLETED',
      }).then(async (savedExp) => {
        if (!savedExp) return;
        const createdRun = await createExperimentRunApi(authFetch, savedExp.id, {
          status: entry.experimentStatus === 'FAILED' ? 'FAILED' : 'COMPLETED',
          executionJobId: entry.jobId ?? null,
          datasetVersionId: selectedDatasetVersionId || null,
          executionEnvironmentLabel: entry.executionEnvironment,
          durationMs: Math.round(entry.durationMs),
          finalMetrics: {
            ...(entry.finalLoss !== null ? { train_loss: entry.finalLoss } : {}),
            ...(entry.valAcc !== null ? { validation_accuracy: entry.valAcc } : {}),
          },
          configuration: {
            dataset: {
              dataset_id: entry.datasetId,
              dataset_version: entry.datasetVersion ?? '1.0.0',
              dataset_version_id: selectedDatasetVersionId || null,
            },
            randomness: {
              python_seed: entry.seed ?? 42,
              numpy_seed: entry.seed ?? 42,
              pytorch_seed: entry.seed ?? 42,
            },
          },
        }).catch(() => null);
        if (createdRun && execResult?.plotHistory?.length) {
          const metricEvents = execResult.plotHistory.slice(-20).map((pt) => ({
            idempotencyKey: `py-${createdRun.run.id}-loss-${pt.epoch}`,
            metricName: 'train_loss',
            split: 'train' as const,
            step: pt.epoch,
            epoch: pt.epoch,
            value: pt.trainLoss,
          }));
          await recordRunMetricsApi(authFetch, createdRun.run.id, metricEvents).catch(() => null);
        }
      });
    }
    setExpTitle('');
    setExpHypothesis('');
    setActiveTab('experiments');
  };

  const handleCopy = (id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      setCode(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleExecutePython();
    }
  };

  // Plot geometry for SVG chart
  const plotPoints = execResult?.plotHistory ?? [];
  const plotSvg = useMemo(() => {
    if (plotPoints.length === 0) return null;
    const width = 520;
    const height = 165;
    const padL = 38;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const maxLoss = Math.max(
      0.2,
      ...plotPoints.map((p) => Math.max(p.trainLoss, p.valLoss ?? 0))
    );
    const minEp = plotPoints[0].epoch;
    const maxEp = Math.max(minEp + 1, plotPoints[plotPoints.length - 1].epoch);

    const xOf = (ep: number) => padL + ((ep - minEp) / (maxEp - minEp)) * innerW;
    const yLoss = (val: number) =>
      padT + innerH - (Math.min(maxLoss, Math.max(0, val)) / maxLoss) * innerH;
    const yAcc = (acc: number) =>
      padT + innerH - Math.min(1, Math.max(0, acc)) * innerH;

    const trainPath = plotPoints
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.epoch).toFixed(1)},${yLoss(p.trainLoss).toFixed(1)}`)
      .join(' ');
    const valPts = plotPoints.filter((p) => p.valLoss !== null);
    const valLossPath = valPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.epoch).toFixed(1)},${yLoss(p.valLoss as number).toFixed(1)}`)
      .join(' ');
    const accPts = plotPoints.filter((p) => p.valAcc !== null);
    const valAccPath = accPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.epoch).toFixed(1)},${yAcc(p.valAcc as number).toFixed(1)}`)
      .join(' ');

    return { width, height, padL, padT, innerW, innerH, maxLoss, trainPath, valLossPath, valAccPath, minEp, maxEp };
  }, [plotPoints]);

  const lastPlot = plotPoints.length > 0 ? plotPoints[plotPoints.length - 1] : null;
  const exceptionLine = execResult?.exception?.line ?? null;

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header + Strict Execution Environment Separation Strip */}
      <section className="studio-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--teal)]">
              <Code2 className="w-3.5 h-3.5" />
              <span>Real Python Engineering Workspace</span>
              <ExecutionEnvironmentBadge
                kind={runtimeProfileId.startsWith('pytorch') ? 'pytorch_execution' : 'python_worker'}
                detail={`Python ${capabilities.pythonVersion}`}
              />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)]">
              8-Stage Neural Network Implementation IDE
            </h1>
            <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
              Write executable Python against real train/val datasets, inspect live variables and tensor shapes, catch and debug real exceptions, profile phase timings, compare Server Python against the separate Browser JS Simulation, and export trained PyTorch checkpoints.
            </p>
          </div>

          {/* Live Runtime Capability Matrix & Worker Pool Telemetry */}
          <div className="studio-card-inset p-3.5 space-y-2 min-w-[300px] max-w-md">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Active Execution Boundary (Verified Live)
              </span>
              {workerPoolStatus && (
                <span className="text-[10px] font-mono text-[var(--ink-2)] tabular-nums">
                  Workers {workerPoolStatus.workerPool.runningWorkers}/{workerPoolStatus.workerPool.maxConcurrentWorkers} · Quota{' '}
                  {workerPoolStatus.quota?.activeJobs ?? 0}/{workerPoolStatus.workerPool.maxConcurrentPerPrincipal}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono">
              <div className="inline-flex items-center gap-1.5 text-[var(--teal)] font-bold">
                <Server className="w-3 h-3 shrink-0" />
                <span>PYTHON {capabilities.pythonVersion}</span>
              </div>
              <div className="text-[var(--ink-2)]">
                Isolation: {capabilities.isolationDriver ?? 'process-sandbox'}
              </div>
              <div className={capabilities.numpyInstalled ? 'text-[var(--emerald)] font-semibold' : 'text-[var(--muted)]'}>
                NumPy: {capabilities.numpyInstalled ? 'Installed' : 'Not Installed'}
              </div>
              <div className={capabilities.torchInstalled ? 'text-[var(--emerald)] font-semibold' : 'text-[var(--muted)]'}>
                PyTorch: {capabilities.torchInstalled ? 'Installed' : 'Not Installed'}
              </div>
            </div>
            <div className="text-[11px] text-[var(--muted)] leading-snug">
              Restricted builtins + AST gate + network egress disabled + RLIMIT caps. Browser JS simulations never masquerade as server Python or PyTorch.
            </div>
          </div>
        </div>

        {/* 8-Stage Progression Bar + Buggy Script Loader */}
        <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="8-Stage Python Progression">
            {PYTHON_PROGRESSION_STAGES.map((st) => {
              const active = !isDebugPreset && activeStageNum === st.stage;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleSelectStage(st)}
                  className={`px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
                  }`}
                >
                  {st.shortTitle}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleLoadBuggyPreset}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
              isDebugPreset
                ? 'btn-pop'
                : 'btn-studio border-[var(--amber)] text-[var(--amber)]'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            Load Buggy Script (Debug)
          </button>
        </div>
      </section>

      {/* Main Split Engineering Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Dataset Loader + Python Editor + Execution Controls */}
        <section className="xl:col-span-6 space-y-4">
          {/* Dataset Loader Card */}
          <div className="studio-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold text-[var(--ink)]">
                <Database className="w-4 h-4 text-[var(--teal)]" />
                <span>Dataset Loader (`load_dataset()`)</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                train={datasetPreview.trainCount} · val={datasetPreview.valCount} · seed={seed}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Dataset
                </label>
                <select
                  aria-label="Dataset selector"
                  value={datasetId}
                  onChange={(e) => setDatasetId(e.target.value as DatasetId)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="xor">xor (nonlinear)</option>
                  <option value="circle">circle (radial)</option>
                  <option value="moons">moons (interleaved)</option>
                  <option value="spiral">spiral (hard)</option>
                  <option value="linear">linear (separable)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Samples ({sampleCount})
                </label>
                <select
                  aria-label="Sample count"
                  value={sampleCount}
                  onChange={(e) => setSampleCount(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value={40}>40 rows</option>
                  <option value={80}>80 rows</option>
                  <option value={120}>120 rows</option>
                  <option value={160}>160 rows</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Noise ({noise.toFixed(2)})
                </label>
                <input
                  type="range"
                  aria-label="Dataset noise"
                  min={0}
                  max={0.25}
                  step={0.02}
                  value={noise}
                  onChange={(e) => setNoise(Number(e.target.value))}
                  className="w-full accent-[var(--teal)] mt-1.5"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Seed
                </label>
                <input
                  type="number"
                  aria-label="Random seed"
                  min={1}
                  max={9999}
                  value={seed}
                  onChange={(e) => setSeed(Math.max(1, Math.min(9999, Number(e.target.value) || 42)))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Runtime Profile
                </label>
                <select
                  aria-label="Runtime profile selector"
                  value={runtimeProfileId}
                  onChange={(e) => setRuntimeProfileId(e.target.value as RuntimeProfileId)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="python_basics">python_basics (CPython 3.11)</option>
                  <option value="scientific_python">scientific_python (NumPy)</option>
                  <option value="pytorch_cpu">pytorch_cpu (PyTorch CPU)</option>
                  <option value="pytorch_gpu">pytorch_gpu (CUDA GPU)</option>
                  <option value="research_runtime">research_runtime (Analytical)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Job Type
                </label>
                <select
                  aria-label="Job type selector"
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value as ExecutionJobType)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="python_script">python_script</option>
                  <option value="numerical_experiment">numerical_experiment</option>
                  <option value="model_training">model_training</option>
                  <option value="model_evaluation">model_evaluation</option>
                  <option value="dataset_analysis">dataset_analysis</option>
                  <option value="model_inference">model_inference</option>
                  <option value="benchmark">benchmark</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Execution Mode
                </label>
                <select
                  aria-label="Execution mode selector"
                  value={executionMode}
                  onChange={(e) => setExecutionMode(e.target.value as 'sync' | 'async')}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="sync">Immediate (POST /executions)</option>
                  <option value="async">Async Queue + SSE (202)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Mounted Dataset Version
                </label>
                <select
                  aria-label="Mounted dataset version selector"
                  value={selectedDatasetVersionId}
                  onChange={(e) => setSelectedDatasetVersionId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="">Built-in load_dataset() only</option>
                  {datasetMountOptions.map((opt) => (
                    <option key={opt.versionId} value={opt.versionId}>
                      {opt.datasetName} v{opt.versionNumber} ({opt.fileFormat})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedProfile && (
              <div className="px-3 py-2 rounded-lg bg-[var(--paper-2)] border border-[var(--line)] text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
                <span className={selectedProfile.available ? 'text-[var(--emerald)] font-semibold' : 'text-[var(--amber)] font-semibold'}>
                  {selectedProfile.displayName}: {selectedProfile.availabilityReason}
                </span>
                <span className="text-[var(--muted)] tabular-nums">
                  Limits: {selectedProfile.defaultLimits.cpuLimit} CPU · {selectedProfile.defaultLimits.memoryLimitMb}MB · {selectedProfile.defaultLimits.timeoutSeconds}s
                </span>
              </div>
            )}

            <div className="studio-card-inset px-3 py-2 text-[11px] font-mono text-[var(--muted)] flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-[var(--ink-2)]">Preview rows:</span>
              {datasetPreview.sampleRows.map((pt, i) => (
                <span key={i} className="tabular-nums">
                  ([{pt.x[0].toFixed(2)}, {pt.x[1].toFixed(2)}], y={pt.y})
                </span>
              ))}
              {sseLog.length > 0 && (
                <span className="text-[var(--teal)]">SSE: {sseLog[sseLog.length - 1]}</span>
              )}
            </div>
          </div>

          {/* Python Code Editor Card */}
          <div className="studio-card overflow-hidden">
            <div className="px-4 py-3 bg-[var(--paper-2)] border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-display font-bold text-[var(--ink)] truncate">
                  {isDebugPreset
                    ? 'Exception Debug Scenario · Unclamped BCE Log Domain Crash'
                    : activeStage.title}
                </div>
                <div className="text-[11px] text-[var(--muted)] mt-0.5">
                  {isDebugPreset
                    ? 'Run this script to inspect the real Python ValueError traceback & diagnostic hint, then clamp p to [1e-7, 1 - 1e-7].'
                    : activeStage.objective}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCode(isDebugPreset ? BUGGY_DEBUG_PRESET : activeStage.pythonCode)
                }
                className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Code
              </button>
            </div>

            {/* Editor Surface with Line Gutter */}
            <div className="flex bg-[var(--sheet)] border-b border-[var(--line)] font-mono text-xs">
              <div
                aria-hidden="true"
                className="select-none py-3 px-2.5 text-right text-[11px] leading-[1.55] bg-[var(--paper-2)] border-r border-[var(--line)] text-[var(--muted-2)] tabular-nums min-w-[2.75rem]"
              >
                {codeLines.map((_, idx) => {
                  const lineNo = idx + 1;
                  const isCrashLine = exceptionLine === lineNo;
                  return (
                    <div
                      key={lineNo}
                      className={
                        isCrashLine
                          ? 'px-1 -mx-1 rounded bg-[var(--amber-soft)] text-[var(--amber)] font-bold'
                          : ''
                      }
                    >
                      {lineNo}
                    </div>
                  );
                })}
              </div>
              <textarea
                aria-label="Python workspace code editor"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                spellCheck={false}
                rows={Math.max(15, Math.min(24, codeLines.length + 1))}
                className="flex-1 p-3 bg-transparent text-[var(--ink)] font-mono text-xs leading-[1.55] focus:outline-none resize-y overflow-x-auto whitespace-pre"
              />
            </div>

            {/* Stage 2 NumPy Reference Comparison Drawer */}
            {activeStage.referenceEquivalent && !isDebugPreset && (
              <div className="border-b border-[var(--line)] bg-[var(--paper-2)]">
                <button
                  type="button"
                  onClick={() => setShowNumpyRef((v) => !v)}
                  className="w-full px-4 py-2 flex items-center justify-between text-[11px] font-display font-bold text-[var(--ink-2)] hover:text-[var(--ink)]"
                >
                  <span>
                    NumPy Vectorized Reference Equivalent (Read-Only · Container NumPy:{' '}
                    {capabilities.numpyInstalled ? 'Installed' : 'Not Installed'})
                  </span>
                  <span className="font-mono text-[var(--teal)]">
                    {showNumpyRef ? 'Hide' : 'Show'}
                  </span>
                </button>
                {showNumpyRef && (
                  <pre className="px-4 pb-3 text-[11px] font-mono text-[var(--ink-2)] overflow-x-auto leading-relaxed">
                    {activeStage.referenceEquivalent}
                  </pre>
                )}
              </div>
            )}

            {/* Execution & Save Toolbar */}
            <div className="p-3.5 bg-[var(--paper-2)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExecutePython}
                    disabled={isRunning}
                    className="btn-pop inline-flex items-center gap-1.5 px-3.5 py-2 text-xs whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isRunning ? 'Executing on Python Server…' : 'Execute Python on Server'}
                  </button>

                  {isRunning && activeJobId && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="btn-studio border-[var(--amber)] text-[var(--amber)] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      <Square className="w-3 h-3" />
                      Cancel Job
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleRunBrowserBenchmark}
                    className="btn-studio inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <Cpu className="w-3.5 h-3.5 text-[var(--violet)]" />
                    Run Browser JS Benchmark
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Experiment label"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="Experiment label…"
                    className="w-36 px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveExperiment}
                    className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Experiment
                  </button>
                </div>
              </div>

              <input
                type="text"
                aria-label="Experiment hypothesis"
                value={expHypothesis}
                onChange={(e) => setExpHypothesis(e.target.value)}
                placeholder="Optional hypothesis for reproducible experiment record…"
                className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-[var(--line)] bg-[var(--sheet)] text-[var(--ink-2)]"
              />
            </div>

            {networkError && (
              <div className="px-4 py-2.5 bg-[var(--amber-soft)] text-[var(--amber)] text-xs font-semibold border-t border-[var(--line)]">
                Worker Transport Error: {networkError}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Output, Plots, Variable Inspector, Exception Debugger, Export, Saved Experiments */}
        <section className="xl:col-span-6 space-y-4">
          <div className="studio-card overflow-hidden">
            {/* Inspector Navigation Tabs */}
            <div className="px-3 pt-3 bg-[var(--paper-2)] border-b border-[var(--line)] flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'output', label: 'Output & Plots' },
                  {
                    id: 'variables',
                    label: `Variable Inspector (${execResult?.variables.length ?? 0})`,
                  },
                  {
                    id: 'debugger',
                    label: execResult?.exception
                      ? `Exception Debugger (${execResult.exception.type})`
                      : 'Exception Debugger',
                  },
                  { id: 'export', label: 'Model Export & Probe' },
                  { id: 'experiments', label: `Saved (${savedExperiments.length})` },
                ] as { id: InspectorTab; label: string }[]
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                const isErrorTab = tab.id === 'debugger' && Boolean(execResult?.exception);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg border-t border-x transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--card)] border-[var(--line)] text-[var(--ink)] -mb-px pb-2'
                        : isErrorTab
                          ? 'bg-[var(--amber-soft)] border-[var(--line)] text-[var(--amber)]'
                          : 'bg-transparent border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="p-4 space-y-4">
              {/* TAB 1: OUTPUT, PLOTS & CROSS-RUNTIME PERFORMANCE */}
              {activeTab === 'output' && (
                <div className="space-y-4">
                  {/* Execution Header Status & Governed Job Lifecycle Trace */}
                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {execResult ? (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-[var(--teal-soft)] text-[var(--teal)]">
                              {execResult.executionEnvironment}
                            </span>
                            <span className="font-mono text-[var(--ink-2)] tabular-nums">
                              {execResult.durationMs.toFixed(2)} ms
                            </span>
                            {execResult.lifecycleState && (
                              <NonColorStatusBadge
                                tone={
                                  execResult.lifecycleState === 'COMPLETED'
                                    ? 'nominal'
                                    : execResult.lifecycleState === 'RUNNING'
                                      ? 'running'
                                      : 'warning'
                                }
                                label={execResult.lifecycleState}
                              />
                            )}
                            {execResult.exception && (
                              <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-[var(--amber-soft)] text-[var(--amber)]">
                                {execResult.exception.type} @ line {execResult.exception.line ?? '?'}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[var(--muted)]">
                            {execResult.variables.length} variables · {execResult.plotHistory.length} plot pts
                          </span>
                        </>
                      ) : (
                        <div className="text-[var(--muted)]">
                          Click <strong>Execute Python on Server</strong> (or press Ctrl/Cmd+Enter) to run this script in isolated Python {capabilities.pythonVersion}.
                        </div>
                      )}
                    </div>

                    {execResult?.jobId && (
                      <div className="pt-2 border-t border-[var(--line-soft)] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[var(--muted)]">
                        <span>
                          Job: <strong className="text-[var(--ink-2)]">{execResult.jobId}</strong> · Profile:{' '}
                          <strong className="text-[var(--ink-2)]">{execResult.runtimeProfileId ?? runtimeProfileId}</strong> · Corr:{' '}
                          <strong className="text-[var(--ink-2)]">{execResult.correlationId ?? 'async'}</strong>
                        </span>
                        {execResult.stateHistory && execResult.stateHistory.length > 0 && (
                          <span>
                            {execResult.stateHistory.map((s) => s.state).join(' → ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Measured Execution Telemetry & Reproducibility Record */}
                  {execResult && (execResult.executionMetrics || execResult.reproducibility) && (
                    <div className="studio-card-inset p-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display font-bold text-[var(--ink)]">
                          Measured Resource Telemetry & Reproducibility Record
                        </span>
                        {execResult.reproducibility?.reproducibilityLevel && (
                          <span className="font-mono text-[10px] text-[var(--teal)] font-semibold uppercase">
                            Level: {String(execResult.reproducibility.reproducibilityLevel)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono tabular-nums">
                        <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">Queue Wait</div>
                          <div className="font-bold text-[var(--ink)]">
                            {execResult.executionMetrics?.queueWaitMs ?? 0} ms
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">Startup</div>
                          <div className="font-bold text-[var(--ink)]">
                            {execResult.executionMetrics?.startupMs ?? execResult.startupMs ?? 0} ms
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">Compute</div>
                          <div className="font-bold text-[var(--ink)]">
                            {execResult.executionMetrics?.executionMs ?? execResult.executionMs ?? execResult.durationMs} ms
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">Peak Memory</div>
                          <div className="font-bold text-[var(--ink)]">
                            {execResult.executionMetrics?.peakMemoryKb ?? execResult.peakMemoryKb ?? 0} KB
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">Outputs</div>
                          <div className="font-bold text-[var(--ink)]">
                            {execResult.collectedArtifacts?.length ?? execResult.executionMetrics?.artifactCount ?? 0} files
                          </div>
                        </div>
                      </div>
                      {execResult.reproducibility && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono text-[var(--muted)] pt-1 border-t border-[var(--line-soft)]">
                          <div className="truncate" title={String(execResult.reproducibility.codeSha256 ?? '')}>
                            code_sha256: <span className="text-[var(--ink-2)]">{String(execResult.reproducibility.codeSha256 ?? '').slice(0, 16)}…</span>
                          </div>
                          <div className="truncate" title={String(execResult.reproducibility.runtimeImageDigest ?? '')}>
                            image_digest: <span className="text-[var(--ink-2)]">{String(execResult.reproducibility.runtimeImageDigest ?? '').slice(0, 22)}…</span>
                          </div>
                          {execResult.reproducibility.datasetVersionId && (
                            <div className="sm:col-span-2 truncate">
                              mounted_dataset: <span className="text-[var(--ink-2)]">{String(execResult.reproducibility.datasetVersionId)}</span>{' '}
                              (sha256: {String(execResult.reproducibility.datasetChecksumSha256 ?? '').slice(0, 14)}…)
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SVG Loss & Validation Accuracy Plot */}
                  {plotSvg && lastPlot && (
                    <div className="studio-card-inset p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-display font-bold text-[var(--ink)]">
                          Training & Validation Metrics (Measured in Server Python)
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                          <span className="text-[var(--amber)]">
                            trainLoss: {lastPlot.trainLoss.toFixed(4)}
                          </span>
                          {lastPlot.valLoss !== null && (
                            <span className="text-[var(--teal)]">
                              valLoss: {lastPlot.valLoss.toFixed(4)}
                            </span>
                          )}
                          {lastPlot.valAcc !== null && (
                            <span className="text-[var(--emerald)] font-bold">
                              valAcc: {(lastPlot.valAcc * 100).toFixed(1)}%
                            </span>
                          )}
                        </div>
                      </div>

                      <svg
                        viewBox={`0 0 ${plotSvg.width} ${plotSvg.height}`}
                        className="w-full h-40 rounded-lg bg-[var(--sheet)] border border-[var(--line)]"
                        role="img"
                        aria-label="Training loss and validation accuracy plot"
                      >
                        {/* Horizontal grid lines */}
                        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                          const y = plotSvg.padT + frac * plotSvg.innerH;
                          return (
                            <line
                              key={frac}
                              x1={plotSvg.padL}
                              y1={y}
                              x2={plotSvg.padL + plotSvg.innerW}
                              y2={y}
                              stroke="var(--line)"
                              strokeWidth="1"
                              strokeDasharray={frac === 1 ? undefined : '3 3'}
                            />
                          );
                        })}
                        <text x={6} y={plotSvg.padT + 8} fontSize="9" fill="var(--muted)" fontFamily="monospace">
                          {plotSvg.maxLoss.toFixed(2)}
                        </text>
                        <text x={6} y={plotSvg.padT + plotSvg.innerH} fontSize="9" fill="var(--muted)" fontFamily="monospace">
                          0.00
                        </text>
                        <text
                          x={plotSvg.padL}
                          y={plotSvg.height - 6}
                          fontSize="9"
                          fill="var(--muted)"
                          fontFamily="monospace"
                        >
                          ep {plotSvg.minEp}
                        </text>
                        <text
                          x={plotSvg.padL + plotSvg.innerW - 28}
                          y={plotSvg.height - 6}
                          fontSize="9"
                          fill="var(--muted)"
                          fontFamily="monospace"
                        >
                          ep {plotSvg.maxEp}
                        </text>

                        <path
                          d={plotSvg.trainPath}
                          fill="none"
                          stroke="var(--amber)"
                          strokeWidth="2.2"
                        />
                        {plotSvg.valLossPath && (
                          <path
                            d={plotSvg.valLossPath}
                            fill="none"
                            stroke="var(--teal)"
                            strokeWidth="2"
                            strokeDasharray="4 2"
                          />
                        )}
                        {plotSvg.valAccPath && (
                          <path
                            d={plotSvg.valAccPath}
                            fill="none"
                            stroke="var(--emerald)"
                            strokeWidth="2.2"
                          />
                        )}
                      </svg>
                    </div>
                  )}

                  {/* Stage 7 / Stage 8 Profile Summary Cards */}
                  {execResult?.profileSummary && (
                    <div className="studio-card-inset p-3.5 space-y-2">
                      <div className="text-xs font-display font-bold text-[var(--ink)]">
                        Measured Server Python Profile Summary
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Object.entries(execResult.profileSummary).map(([k, v]) => (
                          <div
                            key={k}
                            className="p-2 rounded-lg bg-[var(--sheet)] border border-[var(--line)]"
                          >
                            <div className="text-[10px] font-mono text-[var(--muted)]">{k}</div>
                            <div className="text-xs font-mono font-bold text-[var(--ink)] tabular-nums mt-0.5">
                              {String(v)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cross-Runtime Comparison Panel (Server Python vs Browser JS Simulation) */}
                  {(browserBench || activeStageNum === 8) && (
                    <div className="studio-card-inset p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-display font-bold text-[var(--ink)]">
                          Execution Environment Comparison (Strictly Separated)
                        </div>
                        {!browserBench && (
                          <button
                            type="button"
                            onClick={handleRunBrowserBenchmark}
                            className="btn-studio px-2.5 py-1 text-[11px] font-semibold"
                          >
                            Measure Browser JS Simulation Now
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                          <div className="text-[10px] font-mono font-bold text-[var(--teal)]">
                            SERVER PYTHON {capabilities.pythonVersion}
                          </div>
                          <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                            {execResult?.profileSummary?.benchMs
                              ? `${execResult.profileSummary.benchMs} ms`
                              : execResult
                                ? `${execResult.durationMs.toFixed(2)} ms`
                                : 'Run Server Python'}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] tabular-nums">
                            {execResult?.profileSummary?.samplesPerSec
                              ? `${execResult.profileSummary.samplesPerSec} samples/s`
                              : 'CPython scalar loop execution'}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                          <div className="text-[10px] font-mono font-bold text-[var(--violet)]">
                            BROWSER JS SIMULATION (V8)
                          </div>
                          <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                            {browserBench ? `${browserBench.durationMs} ms` : 'Not run yet'}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] tabular-nums">
                            {browserBench
                              ? `${browserBench.samplesPerSec} samples/s · Val ${(
                                  browserBench.finalValAcc * 100
                                ).toFixed(1)}%`
                              : 'Click Run Browser JS Benchmark'}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                          <div className="text-[10px] font-mono font-bold text-[var(--amber)]">
                            NATIVE PYTORCH / BLAS
                          </div>
                          <div className="font-mono font-bold text-[var(--ink)]">
                            {capabilities.torchInstalled ? 'Installed' : 'Not on Host'}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            C++/SIMD vectorized batching; use Model Export (.py) for GPU hosts.
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Standard Output Console */}
                  <div className="studio-card-inset overflow-hidden">
                    <div className="px-3.5 py-2 bg-[var(--paper-2)] border-b border-[var(--line)] flex items-center justify-between text-[11px] font-mono font-semibold text-[var(--ink-2)]">
                      <span>Standard Output (stdout)</span>
                      {execResult?.stdout && (
                        <button
                          type="button"
                          onClick={() => handleCopy('stdout', execResult.stdout)}
                          className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          {copiedId === 'stdout' ? (
                            <Check className="w-3 h-3 text-[var(--emerald)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedId === 'stdout' ? 'Copied' : 'Copy'}
                        </button>
                      )}
                    </div>
                    <pre className="p-3.5 text-xs font-mono text-[var(--ink-2)] overflow-x-auto max-h-60 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                      {execResult?.stdout?.trim()
                        ? execResult.stdout
                        : execResult?.exception
                          ? '(Execution halted with an exception before print output — open Exception Debugger tab.)'
                          : '(No stdout captured yet. Execute Python on Server to view console output.)'}
                    </pre>
                  </div>
                </div>
              )}

              {/* TAB 2: VARIABLE INSPECTOR */}
              {activeTab === 'variables' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-[var(--ink-2)]">
                      Inspects live Python symbols in `workspace.py` namespace (including partial state captured up to an exception).
                    </div>
                    <input
                      type="text"
                      aria-label="Filter variables"
                      value={varQuery}
                      onChange={(e) => setVarQuery(e.target.value)}
                      placeholder="Filter variables…"
                      className="px-2.5 py-1 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                    />
                  </div>

                  {filteredVariables.length === 0 ? (
                    <div className="studio-card-inset p-6 text-center text-xs text-[var(--muted)]">
                      {execResult
                        ? 'No matching variables in scope.'
                        : 'Run Python on the server to populate the live Variable Inspector.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="bg-[var(--paper-2)] text-[var(--muted)] border-b border-[var(--line)]">
                          <tr>
                            <th className="px-3 py-2">Variable</th>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Shape</th>
                            <th className="px-3 py-2 text-right">Bytes</th>
                            <th className="px-3 py-2">Value Preview</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line-soft)] bg-[var(--sheet)]">
                          {filteredVariables.map((v) => (
                            <tr key={v.name}>
                              <td className="px-3 py-2 font-bold text-[var(--teal)]">{v.name}</td>
                              <td className="px-3 py-2 text-[var(--ink-2)]">{v.pyType}</td>
                              <td className="px-3 py-2 text-[var(--violet)]">{v.shape}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-[var(--muted)]">
                                {v.sizeBytes}
                              </td>
                              <td className="px-3 py-2 text-[var(--ink)] max-w-[240px] truncate" title={v.preview}>
                                {v.preview}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: EXCEPTION DEBUGGER */}
              {activeTab === 'debugger' && (
                <div className="space-y-3">
                  {execResult?.exception ? (
                    <div className="space-y-3">
                      <div className="studio-card-inset p-3.5 border-[var(--amber)] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-[var(--amber)]">
                            <AlertTriangle className="w-4 h-4" />
                            <span>
                              {execResult.exception.type}: {execResult.exception.message}
                            </span>
                          </div>
                          {execResult.exception.line !== null && (
                            <span className="px-2 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)] font-mono text-[11px] font-bold">
                              workspace.py:{execResult.exception.line}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                          <strong>Diagnostic Hint:</strong> {execResult.exception.hint}
                        </p>
                      </div>

                      {execResult.exception.line !== null && (
                        <div className="studio-card-inset overflow-hidden">
                          <div className="px-3 py-1.5 bg-[var(--paper-2)] border-b border-[var(--line)] text-[11px] font-mono text-[var(--muted)]">
                            Source Context Around Line {execResult.exception.line}
                          </div>
                          <div className="p-2.5 font-mono text-xs bg-[var(--sheet)] space-y-0.5">
                            {codeLines
                              .slice(
                                Math.max(0, execResult.exception.line - 3),
                                Math.min(codeLines.length, execResult.exception.line + 2)
                              )
                              .map((txt, offset) => {
                                const ln = Math.max(1, execResult.exception!.line! - 2) + offset;
                                const isTarget = ln === execResult.exception!.line;
                                return (
                                  <div
                                    key={ln}
                                    className={`px-2 py-0.5 rounded flex gap-3 ${
                                      isTarget
                                        ? 'bg-[var(--amber-soft)] text-[var(--ink)] font-bold'
                                        : 'text-[var(--muted)]'
                                    }`}
                                  >
                                    <span className="w-6 text-right select-none">{ln}</span>
                                    <span className="whitespace-pre">{txt}</span>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      )}

                      <div className="studio-card-inset overflow-hidden">
                        <div className="px-3 py-1.5 bg-[var(--paper-2)] border-b border-[var(--line)] text-[11px] font-mono text-[var(--muted)]">
                          Full Python Traceback
                        </div>
                        <pre className="p-3 text-[11px] font-mono text-[var(--ink-2)] overflow-x-auto leading-relaxed whitespace-pre-wrap">
                          {execResult.exception.traceback}
                        </pre>
                      </div>
                    </div>
                  ) : (
                    <div className="studio-card-inset p-5 space-y-3 text-center">
                      <div className="text-xs font-display font-bold text-[var(--ink)]">
                        {execResult
                          ? 'Clean Execution — Zero Uncaught Exceptions'
                          : 'Exception Debugger Ready'}
                      </div>
                      <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                        When any script raises a Python exception (`ValueError`, `ZeroDivisionError`, `IndexError`, `ModuleNotFoundError`, `SyntaxError`), this panel captures the exact traceback line, diagnostic hint, and partial variables.
                      </p>
                      <button
                        type="button"
                        onClick={handleLoadBuggyPreset}
                        className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--amber)] border-[var(--amber)]"
                      >
                        <Bug className="w-3.5 h-3.5" />
                        Load Buggy Script to Practice Debugging
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: MODEL EXPORT & LIVE PROBE */}
              {activeTab === 'export' && (
                <div className="space-y-4">
                  {execResult?.exportedModel ? (
                    <>
                      <div className="studio-card-inset p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-[var(--ink)]">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--teal)]" />
                            <span>
                              Live Inference Probe ({execResult.exportedModel.format})
                            </span>
                          </div>
                          {probePrediction !== null && (
                            <span className="px-2.5 py-0.5 rounded font-mono text-xs font-bold bg-[var(--emerald-soft)] text-[var(--emerald)] tabular-nums">
                              ŷ = {probePrediction.toFixed(4)} → Class{' '}
                              {probePrediction >= 0.5 ? '1' : '0'}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <label className="space-y-1">
                            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-2)]">
                              <span>x1</span>
                              <span>{probeX1.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={probeX1}
                              onChange={(e) => setProbeX1(Number(e.target.value))}
                              className="w-full accent-[var(--teal)]"
                            />
                          </label>
                          <label className="space-y-1">
                            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-2)]">
                              <span>x2</span>
                              <span>{probeX2.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={probeX2}
                              onChange={(e) => setProbeX2(Number(e.target.value))}
                              className="w-full accent-[var(--teal)]"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (firebaseUser && execResult.checkpointArtifactId) {
                              void downloadAuthorizedArtifact(
                                authFetch,
                                execResult.checkpointArtifactId,
                                `nna-checkpoint-${datasetId}.json`
                              );
                            } else {
                              downloadTextFile(
                                `nna-checkpoint-${datasetId}.json`,
                                JSON.stringify(execResult.exportedModel, null, 2),
                                'application/json'
                              );
                            }
                          }}
                          className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Checkpoint (.json)
                        </button>
                        {exportedPyTorchCode && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                `exported_mlp_${datasetId}.py`,
                                exportedPyTorchCode,
                                'text/x-python'
                              )
                            }
                            className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                            Download PyTorch Module (.py)
                          </button>
                        )}
                      </div>

                      {exportedPyTorchCode && (
                        <div className="studio-card-inset overflow-hidden">
                          <div className="px-3.5 py-2 bg-[var(--paper-2)] border-b border-[var(--line)] flex items-center justify-between text-[11px] font-mono">
                            <span className="font-semibold text-[var(--ink-2)]">
                              Standalone PyTorch Export (Weights Loaded From Server Training)
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy('pytorch-export', exportedPyTorchCode)}
                              className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)]"
                            >
                              {copiedId === 'pytorch-export' ? (
                                <Check className="w-3 h-3 text-[var(--emerald)]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {copiedId === 'pytorch-export' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <pre className="p-3 text-[11px] font-mono text-[var(--ink-2)] overflow-x-auto max-h-64 overflow-y-auto leading-relaxed">
                            {exportedPyTorchCode}
                          </pre>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="studio-card-inset p-5 space-y-3 text-center">
                      <div className="text-xs font-display font-bold text-[var(--ink)]">
                        No Exported Model Weights Yet
                      </div>
                      <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                        Run Stage 1 (`weights, bias`), Stage 5 (`model_state`), or Stage 8 on the Python server to capture trained weights for live inference probing and JSON/PyTorch export.
                      </p>
                      {exportedPyTorchCode && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(
                              'pytorch_mlp_classifier.py',
                              exportedPyTorchCode,
                              'text/x-python'
                            )
                          }
                          className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Current Stage 6 PyTorch Script (.py)
                        </button>
                      )}
                    </div>
                  )}

                  {/* Collected Output Artifacts from nna_io.save_output() */}
                  {execResult?.collectedArtifacts && execResult.collectedArtifacts.length > 0 && (
                    <div className="studio-card-inset p-3.5 space-y-2.5">
                      <div className="text-xs font-display font-bold text-[var(--ink)]">
                        Collected Output Artifacts (Isolated outputs/ Directory)
                      </div>
                      <div className="space-y-2">
                        {execResult.collectedArtifacts.map((art, idx) => (
                          <div
                            key={`${art.filename}-${idx}`}
                            className="p-2.5 rounded-lg bg-[var(--sheet)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-[var(--ink)] truncate">{art.filename}</div>
                              <div className="text-[10px] text-[var(--muted)] tabular-nums">
                                {art.kind} · {art.sizeBytes} bytes · sha256:{art.sha256.slice(0, 12)}…
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (firebaseUser && art.id) {
                                  void downloadAuthorizedArtifact(authFetch, art.id, art.filename);
                                } else if (art.contentBase64) {
                                  const decoded =
                                    typeof atob === 'function' ? atob(art.contentBase64) : art.contentBase64;
                                  downloadTextFile(art.filename, decoded, art.mimeType);
                                }
                              }}
                              className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: SAVED EXPERIMENTS */}
              {activeTab === 'experiments' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-[var(--ink-2)]">
                      Saved workspace runs persist locally with dataset config, code snapshot, metrics, and checkpoints.
                    </div>
                    {savedExperiments.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            'nna-saved-experiments.json',
                            JSON.stringify(savedExperiments, null, 2),
                            'application/json'
                          )
                        }
                        className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <Download className="w-3 h-3" />
                        Export Registry (.json)
                      </button>
                    )}
                  </div>

                  {savedExperiments.length === 0 ? (
                    <div className="studio-card-inset p-6 text-center text-xs text-[var(--muted)]">
                      No experiments saved yet. Execute any stage and click <strong>Save Experiment</strong> to record reproducible snapshots.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {savedExperiments.map((exp) => (
                        <div
                          key={exp.id}
                          className="studio-card-inset p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-display font-bold text-[var(--ink)]">
                                {exp.title}
                              </span>
                              {exp.experimentStatus && (
                                <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-[var(--paper-2)] border border-[var(--line)] text-[var(--ink-2)]">
                                  {exp.experimentStatus}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-[var(--teal-soft)] text-[var(--teal)]">
                                {exp.executionEnvironment}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                              Stage {exp.stageNumber} · {exp.datasetId} · seed {exp.seed ?? 42} · {exp.durationMs.toFixed(1)}ms
                              {exp.valAcc !== null && ` · Val ${(exp.valAcc * 100).toFixed(1)}%`}
                              {exp.finalLoss !== null && ` · Loss ${exp.finalLoss.toFixed(4)}`}
                            </div>
                            {(exp.hypothesis || exp.observations) && (
                              <div className="text-[11px] text-[var(--ink-2)]">
                                {exp.hypothesis && <span>Hypothesis: {exp.hypothesis}</span>}
                                {exp.observations && <span className="text-[var(--muted)]"> — {exp.observations}</span>}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveStageNum(exp.stageNumber);
                                setDatasetId(exp.datasetId);
                                setCode(exp.code);
                                setIsDebugPreset(false);
                                setActiveTab('output');
                              }}
                              className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <FolderOpen className="w-3 h-3" />
                              Load
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${exp.title}`}
                              onClick={() =>
                                setSavedExperiments((prev) => prev.filter((item) => item.id !== exp.id))
                              }
                              className="btn-studio p-1.5 text-[var(--muted)] hover:text-[var(--amber)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-4 border-t border-[var(--line)]">
                    <ExperimentTrackerPanel labFilter="python-lab" />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};
