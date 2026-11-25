import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  StepForward,
  Trash2,
  Upload,
} from 'lucide-react';
import { LabShell } from './LabShell';
import { PerformanceMetricsDashboard } from './PerformanceMetricsDashboard';
import { ActivationType, SimulationSnapshot } from '../../types/academy';
import {
  BackwardPassResult,
  ExperimentSnapshotRecord,
  GradientCheckReport,
  InitializationMethod,
  NetworkGraphConfig,
  OptimizerStepReport,
  ParameterManagerState,
  SIM_ACTIVATIONS,
  SIM_LOSSES,
  SimActivationType,
  SimDatasetId,
  SimLossType,
  SimOptimizerState,
  SimOptimizerType,
  SimulationComponentStatus,
  SimulationEngineError,
  SimulationExecutionMode,
  SimulationResult,
  TrainingRunResult,
  buildVisualizationModel,
  createExperimentSnapshot,
  createSimOptimizerState,
  executeBackwardPass,
  executeForwardPass,
  exportSimulationToPyTorch,
  initializeParameters,
  l2Norm,
  reproduceExperimentFromSnapshot,
  runSimulationTraining,
  setSingleBias,
  setSingleWeight,
  stepSimOptimizer,
  verifyGradientsFiniteDifference,
} from '../../engine/simulation';
import {
  ComparePythonSimulationResponse,
  compareSimulationWithPython,
} from '../../api/laboratories';

interface SimulationEngineLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
  showEmbeddedPerfMetrics?: boolean;
}

const DEFAULT_CONFIG: NetworkGraphConfig = {
  networkId: 'sim-workbench-net',
  schemaVersion: '1.0',
  initialization: { method: 'xavier', seed: 42 },
  layers: [
    { id: 'input', type: 'input', neurons: 2 },
    { id: 'hidden_1', type: 'hidden', neurons: 3, activation: 'tanh' },
    { id: 'output', type: 'output', neurons: 1, activation: 'sigmoid' },
  ],
};

const OPTIMIZER_OPTIONS: Array<{ id: SimOptimizerType; label: string }> = [
  { id: 'gd', label: 'GD (Batch)' },
  { id: 'sgd', label: 'SGD' },
  { id: 'minibatch_sgd', label: 'Mini-Batch SGD' },
  { id: 'momentum', label: 'Momentum' },
  { id: 'rmsprop', label: 'RMSProp' },
  { id: 'adam', label: 'Adam' },
  { id: 'adamw', label: 'AdamW' },
];

const INITIALIZER_OPTIONS: Array<{ id: InitializationMethod; label: string }> = [
  { id: 'xavier', label: 'Xavier / Glorot' },
  { id: 'he', label: 'He / Kaiming' },
  { id: 'random_uniform', label: 'Uniform [-0.5, 0.5]' },
  { id: 'random_normal', label: 'Normal (σ=0.2)' },
  { id: 'constant', label: 'Constant (0.2)' },
  { id: 'zeros', label: 'Zeros (Symmetry Trap)' },
];

const DATASET_OPTIONS: Array<{
  id: SimDatasetId;
  label: string;
  defaultLoss: SimLossType;
  defaultOutAct: SimActivationType;
}> = [
  { id: 'xor', label: 'XOR Gate (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
  { id: 'and', label: 'AND Gate (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
  { id: 'or', label: 'OR Gate (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
  { id: 'binary_circle', label: 'Binary Circle (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
  { id: 'moons', label: 'Two Moons (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
  { id: 'linear_regression', label: 'Linear Regression (2→H→1)', defaultLoss: 'mse', defaultOutAct: 'linear' },
  { id: 'clusters', label: '2-Cluster Binary (2→H→1)', defaultLoss: 'bce', defaultOutAct: 'sigmoid' },
];

function formatNum(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function renderStatusBadge(status: SimulationComponentStatus) {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--good)]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          COMPLETED
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--accent)]">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          RUNNING
        </span>
      );
    case 'failed':
    case 'invalid_configuration':
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--bad)]">
          <AlertTriangle className="w-3.5 h-3.5" />
          {status === 'invalid_configuration' ? 'INVALID_CONFIG' : 'FAILED'}
        </span>
      );
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--teal)]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          READY
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--muted)]">
          <Square className="w-3 h-3" />
          NOT_EXECUTED
        </span>
      );
  }
}

export const SimulationEngineLab: React.FC<SimulationEngineLabProps> = ({
  onSnapshotChange,
  onValidationPass,
  showEmbeddedPerfMetrics = true,
}) => {
  const [execMode, setExecMode] = useState<SimulationExecutionMode>('inspection');
  const [config, setConfig] = useState<NetworkGraphConfig>(DEFAULT_CONFIG);
  const [initMethod, setInitMethod] = useState<InitializationMethod>('xavier');
  const [seed, setSeed] = useState<number>(42);
  const [parameters, setParameters] = useState<ParameterManagerState>(() =>
    initializeParameters(DEFAULT_CONFIG)
  );

  const [inputs, setInputs] = useState<number[]>([1.0, 0.0]);
  const [targets, setTargets] = useState<number[]>([1.0]);
  const [lossType, setLossType] = useState<SimLossType>('bce');
  const [optimizerType, setOptimizerType] = useState<SimOptimizerType>('adam');
  const [learningRate, setLearningRate] = useState<number>(0.08);
  const [optState, setOptState] = useState<SimOptimizerState>(() =>
    createSimOptimizerState(initializeParameters(DEFAULT_CONFIG), {
      optimizer: 'adam',
      learningRate: 0.08,
    })
  );

  const [status, setStatus] = useState<SimulationComponentStatus>('ready');
  const [lastError, setLastError] = useState<string | null>(null);
  const [forwardResult, setForwardResult] = useState<SimulationResult | null>(null);
  const [backwardResult, setBackwardResult] = useState<BackwardPassResult | null>(null);
  const [gradCheck, setGradCheck] = useState<GradientCheckReport | null>(null);
  const [optimizerComparison, setOptimizerComparison] = useState<{
    report: OptimizerStepReport;
    lossBefore: number;
    lossAfter: number;
    predictionBefore: number[];
    predictionAfter: number[];
  } | null>(null);

  const [stepCursor, setStepCursor] = useState<number | null>(null);
  const [selectedElement, setSelectedElement] = useState<{
    kind: 'neuron' | 'edge';
    layerIndex: number;
    neuronIndex: number;
    fromNeuronIndex?: number;
  }>({ kind: 'neuron', layerIndex: 1, neuronIndex: 0 });

  // Dataset training state
  const [datasetId, setDatasetId] = useState<SimDatasetId>('xor');
  const [trainEpochs, setTrainEpochs] = useState<number>(80);
  const [trainingResult, setTrainingResult] = useState<TrainingRunResult | null>(null);
  const trainAbortRef = useRef<AbortController | null>(null);

  // Snapshot export & reproduce state
  const [snapshotRecord, setSnapshotRecord] = useState<ExperimentSnapshotRecord | null>(null);
  const [snapshotJsonInput, setSnapshotJsonInput] = useState<string>('');
  const [reproduceStatus, setReproduceStatus] = useState<string | null>(null);

  // Browser vs Python comparison state
  const [pythonParity, setPythonParity] = useState<ComparePythonSimulationResponse | null>(null);
  const [pythonParityLoading, setPythonParityLoading] = useState<boolean>(false);
  const [pythonParityError, setPythonParityError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const inSize = config.layers[0].neurons;
  const outSize = config.layers[config.layers.length - 1].neurons;

  const normalizeInputsTargets = (nextIn: number, nextOut: number) => {
    setInputs((prev) =>
      Array.from({ length: nextIn }, (_, idx) => (prev[idx] !== undefined ? prev[idx] : idx === 0 ? 1.0 : 0.0))
    );
    setTargets((prev) =>
      Array.from({ length: nextOut }, (_, idx) => (prev[idx] !== undefined ? prev[idx] : idx === 0 ? 1.0 : 0.0))
    );
  };

  const applyConfigChange = (
    nextConfigInput: NetworkGraphConfig,
    nextMethod = initMethod,
    nextSeed = seed
  ) => {
    const nextConfig: NetworkGraphConfig = {
      ...nextConfigInput,
      initialization: {
        method: nextMethod,
        seed: nextSeed,
        constantValue: 0.2,
      },
    };
    try {
      const nextParams = initializeParameters(nextConfig);
      setConfig(nextConfig);
      setParameters(nextParams);
      setOptState(
        createSimOptimizerState(nextParams, {
          optimizer: optimizerType,
          learningRate,
        })
      );
      normalizeInputsTargets(
        nextConfig.layers[0].neurons,
        nextConfig.layers[nextConfig.layers.length - 1].neurons
      );
      setForwardResult(null);
      setBackwardResult(null);
      setGradCheck(null);
      setOptimizerComparison(null);
      setStepCursor(null);
      setPythonParity(null);
      setLastError(null);
      setStatus('ready');
    } catch (err) {
      setStatus('invalid_configuration');
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  // Run initial forward+backward pass on first mount
  useEffect(() => {
    try {
      const fwd = executeForwardPass({
        config,
        parameters,
        inputs: [inputs],
        executionMode: execMode,
      });
      const bwd = executeBackwardPass({
        config,
        parameters,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      const chk = verifyGradientsFiniteDifference({
        config,
        parameters,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      setForwardResult(fwd);
      setBackwardResult(bwd);
      setGradCheck(chk);
      setStatus('completed');
    } catch (err) {
      setStatus('failed');
      setLastError(err instanceof Error ? err.message : String(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync Academy HUD snapshot
  useEffect(() => {
    const firstOut = forwardResult?.outputs[0]?.[0];
    const totalParams = parameters.layers.reduce(
      (acc, l) => acc + l.outNeurons * l.inNeurons + l.outNeurons,
      0
    );
    const topology = config.layers.map((l) => l.neurons).join(' → ');
    const componentText =
      selectedElement.kind === 'edge'
        ? `Edge W[${selectedElement.layerIndex}][${selectedElement.neuronIndex},${selectedElement.fromNeuronIndex ?? 0}]`
        : `Neuron L${selectedElement.layerIndex}[${selectedElement.neuronIndex}]`;

    onSnapshotChange({
      labId: 'simulation-engine',
      title: 'Modular Neural Network Simulation Engine',
      selectedComponent: componentText,
      summaryMetrics: {
        Environment: 'Browser Float64',
        Topology: topology,
        Parameters: totalParams,
        'Output ŷ[0]': firstOut !== undefined ? Number(firstOut.toFixed(4)) : '—',
        [`Loss (${lossType})`]: backwardResult ? Number(backwardResult.lossValue.toFixed(4)) : '—',
        'Grad Check': gradCheck ? (gradCheck.passed ? 'PASS' : 'FAIL') : 'Pending',
      },
      notes:
        lastError ??
        `Running ${execMode} mode on [${topology}] with ${initMethod} init and ${optimizerType.toUpperCase()}.`,
    });
  }, [
    config,
    parameters,
    forwardResult,
    backwardResult,
    gradCheck,
    lossType,
    optimizerType,
    initMethod,
    execMode,
    selectedElement,
    lastError,
    onSnapshotChange,
  ]);

  const handleRunForward = (customStepLimit?: { maxLayerIndex?: number; maxNeuronIndex?: number }) => {
    try {
      setStatus('running');
      const fwd = executeForwardPass({
        config,
        parameters,
        inputs: [inputs],
        executionMode: execMode,
        stepLimit: customStepLimit,
      });
      setForwardResult(fwd);
      setBackwardResult(null);
      setGradCheck(null);
      setStepCursor(fwd.trace.operations.length > 0 ? fwd.trace.operations.length - 1 : null);
      setStatus('completed');
      setLastError(null);
    } catch (err) {
      setStatus(
        err instanceof SimulationEngineError && err.code === 'INVALID_NETWORK'
          ? 'invalid_configuration'
          : 'failed'
      );
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunBackwardAndVerify = () => {
    try {
      setStatus('running');
      const fwd = executeForwardPass({
        config,
        parameters,
        inputs: [inputs],
        executionMode: execMode,
      });
      const bwd = executeBackwardPass({
        config,
        parameters,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      const chk = verifyGradientsFiniteDifference({
        config,
        parameters,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      setForwardResult(fwd);
      setBackwardResult(bwd);
      setGradCheck(chk);
      setStepCursor(null);
      setStatus('completed');
      setLastError(null);
      if (chk.passed) {
        onValidationPass?.('exploration-complete');
      }
    } catch (err) {
      setStatus('failed');
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStepOptimizer = () => {
    try {
      setStatus('running');
      const fwdBefore = executeForwardPass({
        config,
        parameters,
        inputs: [inputs],
        executionMode: execMode,
      });
      const bwdBefore = executeBackwardPass({
        config,
        parameters,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      const currentOpt =
        optState.learningRate === learningRate && optState.optimizer === optimizerType
          ? optState
          : { ...optState, learningRate, optimizer: optimizerType };
      const stepReport = stepSimOptimizer({
        parameters,
        layerGradients: bwdBefore.layerGradients,
        optimizerState: currentOpt,
      });
      setParameters(stepReport.updatedParams);
      setOptState(stepReport.optimizerStateAfter);

      const fwdAfter = executeForwardPass({
        config,
        parameters: stepReport.updatedParams,
        inputs: [inputs],
        executionMode: execMode,
      });
      const bwdAfter = executeBackwardPass({
        config,
        parameters: stepReport.updatedParams,
        inputs: [inputs],
        targets: [targets],
        lossType,
      });
      setOptimizerComparison({
        report: stepReport,
        lossBefore: bwdBefore.lossValue,
        lossAfter: bwdAfter.lossValue,
        predictionBefore: fwdBefore.outputs[0] ?? [],
        predictionAfter: fwdAfter.outputs[0] ?? [],
      });
      setForwardResult(fwdAfter);
      setBackwardResult(bwdAfter);
      setGradCheck(null);
      setStatus('completed');
      setLastError(null);
    } catch (err) {
      setStatus('failed');
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDatasetTrain = () => {
    trainAbortRef.current?.abort();
    const controller = new AbortController();
    trainAbortRef.current = controller;
    setStatus('running');
    setLastError(null);
    try {
      const dsMeta = DATASET_OPTIONS.find((d) => d.id === datasetId)!;
      const dsConfig: NetworkGraphConfig = {
        networkId: `train-${datasetId}`,
        schemaVersion: '1.0',
        initialization: { method: 'xavier', seed },
        layers: [
          { id: 'input', type: 'input', neurons: 2 },
          { id: 'hidden_1', type: 'hidden', neurons: 6, activation: 'tanh' },
          { id: 'output', type: 'output', neurons: 1, activation: dsMeta.defaultOutAct },
        ],
      };
      const initParams = initializeParameters(dsConfig);
      const res = runSimulationTraining({
        networkConfig: dsConfig,
        initialParameters: initParams,
        trainingConfig: {
          datasetId,
          sampleCount: datasetId === 'and' || datasetId === 'or' || datasetId === 'xor' ? 8 : 64,
          noise: 0.05,
          seed,
          valSplitRatio: 0.25,
          shuffle: true,
          epochs: trainEpochs,
          batchSize: datasetId === 'and' || datasetId === 'or' || datasetId === 'xor' ? 4 : 16,
          learningRate,
          optimizer: optimizerType,
          lossType: dsMeta.defaultLoss,
        },
        signal: controller.signal,
      });
      setConfig(dsConfig);
      setParameters(res.finalParams);
      setOptState(res.optimizerState);
      setLossType(dsMeta.defaultLoss);
      setTrainingResult(res);
      normalizeInputsTargets(2, 1);
      const firstSample = [1.0, 0.0];
      const firstTarget = [1.0];
      setInputs(firstSample);
      setTargets(firstTarget);
      const fwd = executeForwardPass({
        config: dsConfig,
        parameters: res.finalParams,
        inputs: [firstSample],
        executionMode: execMode,
      });
      const bwd = executeBackwardPass({
        config: dsConfig,
        parameters: res.finalParams,
        inputs: [firstSample],
        targets: [firstTarget],
        lossType: dsMeta.defaultLoss,
      });
      setForwardResult(fwd);
      setBackwardResult(bwd);
      setStatus(res.status === 'failed' ? 'failed' : 'completed');
      onValidationPass?.('exploration-complete');
    } catch (err) {
      setStatus('failed');
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportSnapshot = () => {
    const snap = createExperimentSnapshot({
      snapshotType: forwardResult ? 'completed_simulation' : 'saved_configuration',
      simulationId: forwardResult?.simulationId ?? `sim_${Date.now()}`,
      executionMode: execMode,
      networkConfig: config,
      parameters,
      inputs: [inputs],
      targets: [targets],
      lossType,
      optimizerConfig: { optimizer: optimizerType, learningRate },
      results: forwardResult
        ? {
            outputs: forwardResult.outputs,
            loss: backwardResult?.lossValue,
            gradCheckPassed: gradCheck?.passed,
            gradCheckMaxAbsDiff: gradCheck?.maxAbsDiff,
          }
        : undefined,
      traceRefId: forwardResult?.trace.traceId,
    });
    setSnapshotRecord(snap);
    setSnapshotJsonInput(JSON.stringify(snap, null, 2));
    setReproduceStatus(`Snapshot exported (${snap.simulationId}) with deterministic IEEE-754 float64 parameters.`);
  };

  const handleReproduceSnapshot = () => {
    try {
      const reproduced = reproduceExperimentFromSnapshot(snapshotJsonInput);
      const snap = reproduced.snapshot;
      setConfig(snap.networkConfig);
      setParameters(snap.parameters);
      setInputs(snap.inputs[0] ?? [1.0, 0.0]);
      setTargets(snap.targets?.[0] ?? [1.0]);
      if (snap.lossType) setLossType(snap.lossType);
      if (snap.optimizerConfig) {
        setOptimizerType(snap.optimizerConfig.optimizer);
        setLearningRate(snap.optimizerConfig.learningRate);
      }
      setForwardResult(reproduced.reproducedForward);
      if (snap.targets && snap.lossType) {
        const bwd = executeBackwardPass({
          config: snap.networkConfig,
          parameters: snap.parameters,
          inputs: snap.inputs,
          targets: snap.targets,
          lossType: snap.lossType,
        });
        setBackwardResult(bwd);
      }
      setStatus('completed');
      setLastError(null);
      setReproduceStatus(
        reproduced.exactOutputMatch
          ? `Exact IEEE-754 reproduction verified (maxDiff = ${reproduced.maxReproductionDiff.toExponential(2)}).`
          : `Reproduced snapshot (maxDiff = ${reproduced.maxReproductionDiff.toExponential(2)}).`
      );
      onValidationPass?.('exploration-complete');
    } catch (err) {
      setReproduceStatus(`Reproduction failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCompareWithPython = async () => {
    setPythonParityLoading(true);
    setPythonParityError(null);
    try {
      const report = await compareSimulationWithPython({
        config,
        parameters,
        inputs: [inputs],
        atol: 1e-5,
        rtol: 1e-4,
      });
      setPythonParity(report);
    } catch (err) {
      setPythonParityError(err instanceof Error ? err.message : String(err));
    } finally {
      setPythonParityLoading(false);
    }
  };

  const vizModel = useMemo(
    () =>
      buildVisualizationModel({
        config,
        parameters,
        forwardResult,
        backwardResult,
        status,
        lastError: lastError ?? undefined,
      }),
    [config, parameters, forwardResult, backwardResult, status, lastError]
  );

  const pytorchCode = useMemo(
    () =>
      exportSimulationToPyTorch({
        config,
        parameters,
        optimizer: optimizerType,
        learningRate,
        lossType,
      }),
    [config, parameters, optimizerType, learningRate, lossType]
  );

  const perfArch = useMemo(
    () => ({
      label: 'Simulation Engine MLP',
      layers: config.layers.map((layer, idx) => ({
        id: layer.id,
        label: layer.id,
        neurons: layer.neurons,
        activation: (idx === 0
          ? 'linear'
          : layer.activation === 'softmax'
            ? 'linear'
            : layer.activation ?? 'relu') as ActivationType,
      })),
    }),
    [config.layers]
  );

  const activeOps = forwardResult?.trace.operations ?? [];
  const inspectedOp =
    stepCursor !== null && activeOps[stepCursor]
      ? activeOps[stepCursor]
      : activeOps[activeOps.length - 1] ?? null;
  const inspectedOutSnap = inspectedOp
    ? forwardResult?.trace.snapshots[inspectedOp.outputRef]
    : undefined;

  const handleEditEdgeWeight = (blockIdx: number, outIdx: number, inIdx: number, val: number) => {
    if (!Number.isFinite(val)) return;
    const nextParams = setSingleWeight(parameters, blockIdx, outIdx, inIdx, val);
    setParameters(nextParams);
    const fwd = executeForwardPass({
      config,
      parameters: nextParams,
      inputs: [inputs],
      executionMode: execMode,
    });
    const bwd = executeBackwardPass({
      config,
      parameters: nextParams,
      inputs: [inputs],
      targets: [targets],
      lossType,
    });
    setForwardResult(fwd);
    setBackwardResult(bwd);
    setGradCheck(null);
  };

  const handleEditNeuronBias = (blockIdx: number, outIdx: number, val: number) => {
    if (!Number.isFinite(val)) return;
    const nextParams = setSingleBias(parameters, blockIdx, outIdx, val);
    setParameters(nextParams);
    const fwd = executeForwardPass({
      config,
      parameters: nextParams,
      inputs: [inputs],
      executionMode: execMode,
    });
    const bwd = executeBackwardPass({
      config,
      parameters: nextParams,
      inputs: [inputs],
      targets: [targets],
      lossType,
    });
    setForwardResult(fwd);
    setBackwardResult(bwd);
    setGradCheck(null);
  };

  const addHiddenLayer = () => {
    const hiddenCount = config.layers.filter((l) => l.type === 'hidden').length;
    if (hiddenCount >= 4) return;
    const newLayers = [
      ...config.layers.slice(0, -1),
      {
        id: `hidden_${hiddenCount + 1}`,
        type: 'hidden' as const,
        neurons: 3,
        activation: 'relu' as SimActivationType,
      },
      config.layers[config.layers.length - 1],
    ];
    applyConfigChange({ ...config, layers: newLayers });
  };

  const removeLastHiddenLayer = () => {
    const hiddenCount = config.layers.filter((l) => l.type === 'hidden').length;
    if (hiddenCount <= 0 || config.layers.length <= 2) return;
    const newLayers = [
      ...config.layers.slice(0, -2),
      config.layers[config.layers.length - 1],
    ];
    applyConfigChange({ ...config, layers: newLayers });
  };

  const svgW = 580;
  const svgH = 290;
  const colSpacing = vizModel.layers.length > 1 ? (svgW - 120) / (vizModel.layers.length - 1) : 0;

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    vizModel.layers.forEach((layer, lIdx) => {
      const cx = 60 + lIdx * colSpacing;
      const count = layer.neurons.length;
      const stepY = Math.min(48, (svgH - 70) / Math.max(1, count));
      const startY = svgH / 2 - ((count - 1) * stepY) / 2;
      layer.neurons.forEach((n) => {
        map.set(`${lIdx}:${n.neuronIndex}`, { x: cx, y: startY + n.neuronIndex * stepY });
      });
    });
    return map;
  }, [vizModel.layers, colSpacing]);

  const visualView = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)]">
            Engine Mode
          </span>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--card-2)] border border-[var(--line)]">
            {(['guided', 'inspection', 'experiment'] as SimulationExecutionMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setExecMode(m)}
                className={`px-2.5 py-1 rounded text-xs font-semibold capitalize whitespace-nowrap shrink-0 ${
                  execMode === m
                    ? 'bg-[var(--pop-bg)] text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
            {forwardResult ? `${forwardResult.trace.totalDurationMs.toFixed(2)} ms · Float64` : 'Ready'}
          </span>
          {renderStatusBadge(status)}
        </div>
      </div>

      {lastError && (
        <div className="p-3 rounded-lg border border-[var(--bad)] bg-[var(--bad-soft)]/30 text-xs text-[var(--bad)] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="font-mono">{lastError}</span>
        </div>
      )}

      <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[var(--ink)]">
            Live Computational Network Graph (Click any Neuron or Edge to Inspect & Edit)
          </span>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            Layout: W[out, in] · PyTorch compatible
          </span>
        </div>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto select-none">
          {vizModel.edges.map((edge) => {
            const p1 = nodePositions.get(`${edge.fromLayerIndex}:${edge.fromNeuronIndex}`);
            const p2 = nodePositions.get(`${edge.toLayerIndex}:${edge.toNeuronIndex}`);
            if (!p1 || !p2) return null;
            const isSel =
              selectedElement.kind === 'edge' &&
              selectedElement.layerIndex === edge.toLayerIndex &&
              selectedElement.neuronIndex === edge.toNeuronIndex &&
              selectedElement.fromNeuronIndex === edge.fromNeuronIndex;
            const mag = Math.min(3.6, Math.max(1.0, Math.abs(edge.weight) * 1.6));
            const strokeColor = isSel
              ? '#eab308'
              : edge.weight >= 0
                ? 'rgba(13, 148, 136, 0.72)'
                : 'rgba(225, 29, 72, 0.72)';
            return (
              <g
                key={edge.id}
                onClick={() =>
                  setSelectedElement({
                    kind: 'edge',
                    layerIndex: edge.toLayerIndex,
                    neuronIndex: edge.toNeuronIndex,
                    fromNeuronIndex: edge.fromNeuronIndex,
                  })
                }
                className="cursor-pointer"
              >
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={strokeColor}
                  strokeWidth={isSel ? mag + 1.8 : mag}
                />
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="transparent"
                  strokeWidth={10}
                />
              </g>
            );
          })}

          {vizModel.layers.map((layer) => {
            const labelPos = nodePositions.get(`${layer.layerIndex}:0`);
            return (
              <g key={layer.layerId}>
                {labelPos && (
                  <text
                    x={labelPos.x}
                    y={18}
                    textAnchor="middle"
                    className="fill-[var(--muted)] font-mono text-[10px]"
                  >
                    {layer.layerId} ({layer.type === 'input' ? 'in' : layer.activation})
                  </text>
                )}
                {layer.neurons.map((n) => {
                  const pos = nodePositions.get(`${layer.layerIndex}:${n.neuronIndex}`);
                  if (!pos) return null;
                  const isSel =
                    selectedElement.kind === 'neuron' &&
                    selectedElement.layerIndex === layer.layerIndex &&
                    selectedElement.neuronIndex === n.neuronIndex;
                  const actVal = n.activationA ?? 0;
                  const fill =
                    layer.type === 'input'
                      ? '#1e293b'
                      : actVal >= 0
                        ? '#0f766e'
                        : '#9f1239';
                  return (
                    <g
                      key={`${layer.layerId}-${n.neuronIndex}`}
                      onClick={() =>
                        setSelectedElement({
                          kind: 'neuron',
                          layerIndex: layer.layerIndex,
                          neuronIndex: n.neuronIndex,
                        })
                      }
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={19}
                        fill={fill}
                        stroke={isSel ? '#eab308' : '#94a3b8'}
                        strokeWidth={isSel ? 3 : 1.5}
                      />
                      <text
                        x={pos.x}
                        y={pos.y + 3}
                        textAnchor="middle"
                        className="fill-white font-mono text-[10px] font-bold"
                      >
                        {formatNum(n.activationA, 2)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Selection Inspector (Neuron or Weight Edge) */}
      <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
        {selectedElement.kind === 'edge' && selectedElement.layerIndex > 0 ? (
          (() => {
            const bIdx = selectedElement.layerIndex - 1;
            const outIdx = selectedElement.neuronIndex;
            const inIdx = selectedElement.fromNeuronIndex ?? 0;
            const weightVal = parameters.layers[bIdx]?.weights[outIdx]?.[inIdx] ?? 0;
            const gradVal = backwardResult?.layerGradients[bIdx]?.dL_dW[outIdx]?.[inIdx];
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[var(--ink)] font-mono">
                    Synapse W[{selectedElement.layerIndex}][{outIdx}, {inIdx}]
                  </p>
                  <p className="text-[11px] text-[var(--muted)] font-mono tabular-nums">
                    ∂L/∂W = {formatNum(gradVal, 5)} · Adjust weight directly to inspect live output shift
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Selected weight slider"
                    type="range"
                    min={-3}
                    max={3}
                    step={0.05}
                    value={weightVal}
                    onChange={(e) => handleEditEdgeWeight(bIdx, outIdx, inIdx, Number(e.target.value))}
                    className="w-32"
                  />
                  <input
                    aria-label="Selected weight numeric value"
                    type="number"
                    step={0.1}
                    value={Number(weightVal.toFixed(4))}
                    onChange={(e) => handleEditEdgeWeight(bIdx, outIdx, inIdx, Number(e.target.value))}
                    className="w-20 px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-xs tabular-nums"
                  />
                </div>
              </div>
            );
          })()
        ) : (
          (() => {
            const lIdx = selectedElement.layerIndex;
            const nIdx = selectedElement.neuronIndex;
            const layerModel = vizModel.layers[lIdx];
            const neuronModel = layerModel?.neurons[nIdx];
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[var(--ink)] font-mono">
                    {layerModel?.layerId ?? `layer_${lIdx}`} · Neuron [{nIdx}]
                  </p>
                  <p className="text-[11px] text-[var(--muted)] font-mono tabular-nums">
                    z = {formatNum(neuronModel?.preActivationZ, 4)} · a = {formatNum(neuronModel?.activationA, 4)} · δ (∂L/∂z) = {formatNum(neuronModel?.deltaGrad, 5)}
                  </p>
                </div>
                {lIdx > 0 && neuronModel?.bias !== null && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[var(--muted)]">Bias b:</span>
                    <input
                      aria-label="Selected neuron bias slider"
                      type="range"
                      min={-3}
                      max={3}
                      step={0.05}
                      value={neuronModel?.bias ?? 0}
                      onChange={(e) => handleEditNeuronBias(lIdx - 1, nIdx, Number(e.target.value))}
                      className="w-28"
                    />
                    <input
                      aria-label="Selected neuron bias value"
                      type="number"
                      step={0.1}
                      value={Number((neuronModel?.bias ?? 0).toFixed(4))}
                      onChange={(e) => handleEditNeuronBias(lIdx - 1, nIdx, Number(e.target.value))}
                      className="w-20 px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            );
          })()
        )}
      </div>

      {/* Step-by-Step Operation Playback */}
      <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[var(--ink)]">
              Step-by-Step Operation Playback ({activeOps.length} Ops Recorded)
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              Inspect individual operations, formulas, tensor shapes, and immutable snapshots.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleRunForward({ maxLayerIndex: 0 })}
              className="btn-studio px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Step Layer 1
            </button>
            <button
              type="button"
              onClick={() => {
                const next = stepCursor === null ? Math.max(0, activeOps.length - 2) : Math.max(0, stepCursor - 1);
                setStepCursor(next);
              }}
              disabled={activeOps.length === 0}
              className="btn-studio px-2 py-1 text-xs inline-flex items-center whitespace-nowrap shrink-0 disabled:opacity-40"
              aria-label="Previous step"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeOps.length === 0) {
                  handleRunForward();
                  return;
                }
                const next = stepCursor === null ? 0 : Math.min(activeOps.length - 1, stepCursor + 1);
                setStepCursor(next);
              }}
              className="btn-studio px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <StepForward className="w-3.5 h-3.5" />
              Next Op
            </button>
            <button
              type="button"
              onClick={() => handleRunForward()}
              className="btn-studio px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              aria-label="Run full trace"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              All Ops
            </button>
          </div>
        </div>

        {inspectedOp && (
          <div className="p-2.5 rounded-lg bg-[var(--paper-2)] border border-[var(--line)] font-mono text-[11px] space-y-1 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--ink)]">
              <span className="font-bold">
                Op #{inspectedOp.order}: {inspectedOp.type} ({inspectedOp.layerId}) — {inspectedOp.formula}
              </span>
              <span className="text-[var(--teal)]">
                in {JSON.stringify(inspectedOp.inputShape)} → out {JSON.stringify(inspectedOp.outputShape)}
              </span>
            </div>
            {inspectedOutSnap && (
              <p className="text-[var(--muted)]">
                Snapshot {inspectedOutSnap.refId}: [{inspectedOutSnap.values.slice(0, 8).map((v) => v.toFixed(4)).join(', ')}]
              </p>
            )}
          </div>
        )}
      </div>

      {/* Dataset Training Convergence History */}
      {trainingResult && (
        <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--ink)]">
              Training History ({trainingResult.config.datasetId.toUpperCase()} · {trainingResult.config.optimizer.toUpperCase()})
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
              {trainingResult.epochHistory.length} epochs · Final Train Loss:{' '}
              {trainingResult.epochHistory[trainingResult.epochHistory.length - 1]?.trainLoss.toFixed(5) ?? '—'}
              {trainingResult.epochHistory[trainingResult.epochHistory.length - 1]?.trainAccuracy !== null
                ? ` · Acc: ${((trainingResult.epochHistory[trainingResult.epochHistory.length - 1]?.trainAccuracy ?? 0) * 100).toFixed(1)}%`
                : ''}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 font-mono text-[10px] tabular-nums">
            {trainingResult.epochHistory.slice(-8).map((h) => (
              <div
                key={h.epoch}
                className="p-1.5 rounded border border-[var(--line)] bg-[var(--paper-2)] text-center"
              >
                <div className="text-[var(--muted)]">E{h.epoch}</div>
                <div className="font-bold text-[var(--ink)]">{h.trainLoss.toFixed(3)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const mathematicalView = (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
            Forward Layer Tensors (Z = W·A + b, A = f(Z))
          </h4>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            Targets y = [{targets.map((v) => v.toFixed(2)).join(', ')}] · Loss({lossType}) ={' '}
            {formatNum(backwardResult?.lossValue, 5)}
          </span>
        </div>

        {forwardResult?.layerRecords.map((rec) => (
          <div
            key={rec.layerId}
            className="p-3 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] font-mono text-[11px] space-y-1 tabular-nums"
          >
            <div className="flex items-center justify-between font-bold text-[var(--ink)]">
              <span>{rec.layerId} ({rec.activation})</span>
              <span className="text-[var(--teal)]">W shape [{rec.weightShape.join('×')}]</span>
            </div>
            <div className="text-[var(--ink-2)]">
              Z = [{rec.preActivationZ[0]?.map((v) => v.toFixed(4)).join(', ')}]
            </div>
            <div className="text-[var(--accent)]">
              A = [{rec.outputA[0]?.map((v) => v.toFixed(4)).join(', ')}]
            </div>
          </div>
        ))}
      </div>

      {backwardResult && (
        <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
          <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
            Backpropagation Chain-Rule Breakdown (∂L/∂W = ∂L/∂a · da/dz · dz/dw)
          </h4>
          {backwardResult.layerGradients.map((lg) => (
            <div
              key={lg.layerId}
              className="p-3 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] font-mono text-[11px] space-y-1 tabular-nums"
            >
              <div className="font-bold text-[var(--ink)]">{lg.layerId}</div>
              <div className="text-[var(--ink-2)]">
                ||δ||₂ = {l2Norm(lg.dL_dZ[0] ?? []).toExponential(3)} · ||∇W||₂ = {lg.weightGradNorm.toExponential(3)} · ||∇b||₂ = {lg.biasGradNorm.toExponential(3)}
              </div>
            </div>
          ))}
          {backwardResult.chainRuleTerms.slice(0, 6).map((term, idx) => (
            <div
              key={`${term.layerId}-${idx}`}
              className="p-2 rounded border border-[var(--line)]/60 bg-[var(--paper-2)] font-mono text-[10px] text-[var(--muted)] tabular-nums"
            >
              {term.equation}
            </div>
          ))}
        </div>
      )}

      {gradCheck && (
        <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
              Finite-Difference Gradient Verification (Central Difference ε = {gradCheck.epsilon})
            </h4>
            <span
              className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${
                gradCheck.passed ? 'text-[var(--good)]' : 'text-[var(--bad)]'
              }`}
            >
              {gradCheck.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {gradCheck.passed ? 'VERIFIED' : 'MISMATCH'} (maxRel={gradCheck.maxRelDiff.toExponential(2)})
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-[11px] tabular-nums">
              <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                <tr>
                  <th className="py-1.5 pr-2">Param</th>
                  <th className="py-1.5 pr-2">Analytical</th>
                  <th className="py-1.5 pr-2">Numerical</th>
                  <th className="py-1.5 pr-2">Rel Error</th>
                  <th className="py-1.5">Check</th>
                </tr>
              </thead>
              <tbody>
                {gradCheck.items.slice(0, 8).map((item, idx) => (
                  <tr key={`${item.layerId}-${item.paramKind}-${idx}`} className="border-b border-[var(--line)]/50">
                    <td className="py-1 pr-2 font-semibold">
                      {item.layerId}.{item.paramKind === 'weight' ? `W[${item.outNeuron},${item.inIndex}]` : `b[${item.outNeuron}]`}
                    </td>
                    <td className="py-1 pr-2">{item.analytical.toExponential(3)}</td>
                    <td className="py-1 pr-2">{item.numerical.toExponential(3)}</td>
                    <td className="py-1 pr-2">{item.relDiff.toExponential(2)}</td>
                    <td className={`py-1 font-bold ${item.passed ? 'text-[var(--good)]' : 'text-[var(--bad)]'}`}>
                      {item.passed ? 'PASS' : 'FAIL'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {optimizerComparison && (
        <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
              Optimizer Step Comparison ({optimizerComparison.report.optimizer.toUpperCase()} · Step #{optimizerComparison.report.step})
            </h4>
            <span className="font-mono text-[11px] text-[var(--teal)] tabular-nums">
              ΔLoss = {(optimizerComparison.lossAfter - optimizerComparison.lossBefore).toExponential(3)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-[11px] tabular-nums">
            <div className="p-2.5 rounded border border-[var(--line)] bg-[var(--paper-2)]">
              <div className="text-[var(--muted)]">Before Step</div>
              <div>Loss: {optimizerComparison.lossBefore.toFixed(6)}</div>
              <div>ŷ[0]: {optimizerComparison.predictionBefore[0]?.toFixed(6) ?? '—'}</div>
            </div>
            <div className="p-2.5 rounded border border-[var(--line)] bg-[var(--paper-2)]">
              <div className="text-[var(--muted)]">After Step</div>
              <div className="font-bold text-[var(--ink)]">
                Loss: {optimizerComparison.lossAfter.toFixed(6)}
              </div>
              <div className="font-bold text-[var(--teal)]">
                ŷ[0]: {optimizerComparison.predictionAfter[0]?.toFixed(6) ?? '—'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const computationalView = (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
              Cross-Runtime Numerical Parity (Browser Float64 vs Isolated Server Python)
            </h4>
            <p className="text-[11px] text-[var(--muted)]">
              Sends current network graph, W[out,in], biases, and input tensor to /api/v1/simulations/compare-python.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCompareWithPython}
            disabled={pythonParityLoading}
            className="btn-pop px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {pythonParityLoading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Comparing...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Verify Against Server Python
              </>
            )}
          </button>
        </div>

        {pythonParityError && (
          <div className="p-2.5 rounded border border-[var(--bad)] text-xs font-mono text-[var(--bad)]">
            {pythonParityError}
          </div>
        )}

        {pythonParity && (
          <div className="p-3 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] font-mono text-[11px] space-y-1.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--ink)]">
                {pythonParity.pythonEnvironment} ({pythonParity.durationMs} ms)
              </span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  pythonParity.withinTolerance ? 'text-[var(--good)]' : 'text-[var(--bad)]'
                }`}
              >
                {pythonParity.withinTolerance ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {pythonParity.withinTolerance ? 'WITHIN TOLERANCE' : 'EXCEEDS TOLERANCE'}
              </span>
            </div>
            <div>
              maxAbsDiff = {pythonParity.maxAbsDiff.toExponential(3)} · maxRelDiff = {pythonParity.maxRelDiff.toExponential(3)}
            </div>
            <div className="text-[var(--muted)]">
              Browser Output: [{pythonParity.browserOutputs[0]?.map((v) => v.toFixed(6)).join(', ')}] | Python Output: [{pythonParity.pythonOutputs[0]?.map((v) => v.toFixed(6)).join(', ')}]
            </div>
          </div>
        )}
      </div>

      <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
            Equivalent PyTorch nn.Module Implementation
          </h4>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(pytorchCode);
              setCopiedCode(true);
              setTimeout(() => setCopiedCode(false), 1600);
            }}
            className="btn-studio px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3 h-3" />
            {copiedCode ? 'Copied' : 'Copy Code'}
          </button>
        </div>
        <pre className="p-3 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] font-mono text-[11px] overflow-x-auto text-[var(--ink-2)]">
          {pytorchCode}
        </pre>
      </div>

      <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--sheet)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
              Reproducible Experiment Snapshot (JSON Serialization)
            </h4>
            <p className="text-[11px] text-[var(--muted)]">
              Captures full graph config, W/b tensors, seed, inputs, targets, loss, and optimizer config.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportSnapshot}
              className="btn-studio px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              Export Snapshot
            </button>
            <button
              type="button"
              onClick={handleReproduceSnapshot}
              disabled={!snapshotJsonInput.trim()}
              className="btn-pop px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Upload className="w-3 h-3" />
              Reproduce Run
            </button>
          </div>
        </div>
        {reproduceStatus && (
          <p className="font-mono text-[11px] text-[var(--teal)]">{reproduceStatus}</p>
        )}
        <textarea
          aria-label="Experiment snapshot JSON"
          rows={5}
          value={snapshotJsonInput}
          onChange={(e) => setSnapshotJsonInput(e.target.value)}
          placeholder="Click Export Snapshot to serialize the current experiment state..."
          className="w-full p-2.5 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] font-mono text-[11px] text-[var(--ink)]"
        />
        {snapshotRecord && (
          <div className="font-mono text-[10px] text-[var(--muted)]">
            Engine v{snapshotRecord.engineVersion} · Trace Schema v{snapshotRecord.traceSchemaVersion} · Snapshots:{' '}
            {forwardResult ? Object.keys(forwardResult.trace.snapshots).length : 0} immutable refs
          </div>
        )}
      </div>
    </div>
  );

  const controls = (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
            Network Architecture
          </h4>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={addHiddenLayer}
              className="btn-studio px-2 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3 h-3" />
              Hidden
            </button>
            <button
              type="button"
              onClick={removeLastHiddenLayer}
              disabled={config.layers.length <= 2}
              className="btn-studio px-2 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
              aria-label="Remove hidden layer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {config.layers.map((layer, idx) => (
            <div
              key={layer.id}
              className="flex items-center gap-2 p-2 rounded-lg border border-[var(--line)] bg-[var(--sheet)] text-xs"
            >
              <span className="font-mono text-[11px] font-semibold text-[var(--ink)] w-20 truncate">
                {layer.id}
              </span>
              <input
                aria-label={`${layer.id} neuron count`}
                type="number"
                min={1}
                max={8}
                value={layer.neurons}
                onChange={(e) => {
                  const n = Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1)));
                  const nextLayers = config.layers.map((l, i) => (i === idx ? { ...l, neurons: n } : l));
                  applyConfigChange({ ...config, layers: nextLayers });
                }}
                className="w-12 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-xs tabular-nums"
              />
              {layer.type !== 'input' ? (
                <select
                  aria-label={`${layer.id} activation`}
                  value={layer.activation ?? 'relu'}
                  onChange={(e) => {
                    const act = e.target.value as SimActivationType;
                    const nextLayers = config.layers.map((l, i) => (i === idx ? { ...l, activation: act } : l));
                    applyConfigChange({ ...config, layers: nextLayers });
                  }}
                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-[11px]"
                >
                  {Object.values(SIM_ACTIVATIONS).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11px] font-mono text-[var(--muted)]">input features</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--line)] space-y-2">
        <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
          Parameter Initializer & Seed
        </h4>
        <div className="grid grid-cols-3 gap-2">
          <select
            aria-label="Initialization method"
            value={initMethod}
            onChange={(e) => {
              const m = e.target.value as InitializationMethod;
              setInitMethod(m);
              applyConfigChange(config, m, seed);
            }}
            className="col-span-2 px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono"
          >
            {INITIALIZER_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Random seed"
            type="number"
            value={seed}
            onChange={(e) => setSeed(Math.round(Number(e.target.value) || 1))}
            className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono tabular-nums"
          />
        </div>
        <button
          type="button"
          onClick={() => applyConfigChange(config, initMethod, seed)}
          className="w-full btn-studio py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Re-initialize Weights & Reset Trace
        </button>
      </div>

      <div className="pt-3 border-t border-[var(--line)] space-y-2">
        <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
          Input Tensor x[{inSize}] & Target y[{outSize}]
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            {inputs.slice(0, inSize).map((val, idx) => (
              <label key={`x-${idx}`} className="flex items-center gap-1.5 text-[11px] font-mono">
                <span className="w-6 text-[var(--muted)]">x{idx + 1}:</span>
                <input
                  type="number"
                  step={0.1}
                  value={val}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    setInputs((prev) => prev.map((p, i) => (i === idx ? v : p)));
                  }}
                  className="w-full px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--sheet)] tabular-nums"
                />
              </label>
            ))}
          </div>
          <div className="space-y-1">
            {targets.slice(0, outSize).map((val, idx) => (
              <label key={`y-${idx}`} className="flex items-center gap-1.5 text-[11px] font-mono">
                <span className="w-6 text-[var(--muted)]">y{idx + 1}:</span>
                <input
                  type="number"
                  step={0.1}
                  value={val}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    setTargets((prev) => prev.map((p, i) => (i === idx ? v : p)));
                  }}
                  className="w-full px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--sheet)] tabular-nums"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--line)] space-y-2">
        <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
          Loss, Backprop & Optimizer Step
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Loss function"
            value={lossType}
            onChange={(e) => setLossType(e.target.value as SimLossType)}
            className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono"
          >
            {Object.values(SIM_LOSSES).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Optimizer algorithm"
            value={optimizerType}
            onChange={(e) => {
              const nextOpt = e.target.value as SimOptimizerType;
              setOptimizerType(nextOpt);
              setOptState(
                createSimOptimizerState(parameters, {
                  optimizer: nextOpt,
                  learningRate,
                })
              );
            }}
            className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono"
          >
            {OPTIMIZER_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-[var(--muted)]">Learning Rate η = {learningRate.toFixed(3)}</span>
          <input
            aria-label="Learning rate slider"
            type="range"
            min={0.005}
            max={0.5}
            step={0.005}
            value={learningRate}
            onChange={(e) => setLearningRate(Number(e.target.value))}
            className="w-32"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleRunForward()}
            className="btn-studio py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3" />
            Forward Pass
          </button>
          <button
            type="button"
            onClick={handleRunBackwardAndVerify}
            className="btn-studio py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-3 h-3" />
            Backprop + Check
          </button>
        </div>

        <button
          type="button"
          onClick={handleStepOptimizer}
          className="w-full btn-pop py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <StepForward className="w-3.5 h-3.5" />
          Step Optimizer Update (+1 Step)
        </button>
      </div>

      <div className="pt-3 border-t border-[var(--line)] space-y-2">
        <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
          Full Dataset Training Loop
        </h4>
        <div className="grid grid-cols-3 gap-2">
          <select
            aria-label="Training dataset"
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value as SimDatasetId)}
            className="col-span-2 px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono"
          >
            {DATASET_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Training epochs"
            type="number"
            min={5}
            max={400}
            value={trainEpochs}
            onChange={(e) =>
              setTrainEpochs(Math.max(5, Math.min(400, Math.round(Number(e.target.value) || 20))))
            }
            className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-xs font-mono tabular-nums"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDatasetTrain}
            className="flex-1 btn-studio py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3" />
            Train Dataset
          </button>
          <button
            type="button"
            onClick={() => trainAbortRef.current?.abort()}
            className="btn-studio px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            aria-label="Cancel training"
          >
            <Square className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {showEmbeddedPerfMetrics && (
        <PerformanceMetricsDashboard
          architecture={perfArch}
          topologyLabel="Simulation Engine MLP"
          defaultBatchSize={1}
          sourceLabel="IEEE-754 FLOAT64 ENGINE"
        />
      )}

      <LabShell
        title="Modular Neural Network Simulation Engine"
        subtitle="Real Float64 Computation · Backpropagation · Finite-Diff Gradient Check · Snapshot Replay"
        selectedComponent={
          selectedElement.kind === 'edge'
            ? `W[${selectedElement.layerIndex}][${selectedElement.neuronIndex},${selectedElement.fromNeuronIndex ?? 0}]`
            : `Neuron L${selectedElement.layerIndex}[${selectedElement.neuronIndex}]`
        }
        visualView={visualView}
        mathematicalView={mathematicalView}
        computationalView={computationalView}
        controls={controls}
      />
    </div>
  );
};
