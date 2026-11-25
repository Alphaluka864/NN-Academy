import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Code2,
  Compass,
  FileText,
  FlaskConical,
  HelpCircle,
  Search,
  Type,
} from 'lucide-react';
import {
  AcademyProgressState,
  LabDifficultyEvidence,
  LabExperimentRun,
  LabId,
  LabLearningMode,
  LabNotebookEntry,
  LabPanelId,
  LabProgressionMap,
  ResearchDossierEntry,
  SimulationSnapshot,
} from '../types/academy';
import { LabRouter } from './labs/LabRouter';
import { resolveLabArchitecture } from '../engine/performanceMetrics';
import {
  DEFAULT_ASSISTANCE_STATS,
  DEFAULT_EVIDENCE,
  LEARNING_MODES,
  countVerifiedLevels,
  createDefaultNotebookEntry,
  getHighestUnlockedDifficulty,
  getProgressiveLabProfile,
} from '../engine/progressiveLab';
import {
  AssessmentAndProgressionPanel,
  CollapsibleLabPanel,
  ExecutionAndChallengePanel,
  InspectionPanel,
  LabOrientationCard,
  LearningAndGuidedPanel,
  NotebookPanel,
} from './labs/ProgressiveLabComponents';
import { GlossaryModal } from './GlossaryModal';

interface LaboratoriesHubProps {
  activeLab: LabId;
  onSelectLab: (lab: LabId) => void;
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass: (checkType: string) => void;
  onResearchReport: () => void;
  onSaveDossierEntry?: (entry: ResearchDossierEntry) => void;
  savedDossier?: ResearchDossierEntry[];
  simulationSnapshot?: SimulationSnapshot | null;
  progress?: AcademyProgressState;
  onSelectLesson?: (lessonId: string) => void;
  onOpenSearch?: () => void;
}

const LAB_MODE_STORAGE_KEY = 'nn_academy_lab_mode_v1';
const LAB_ORIENTATION_STORAGE_KEY = 'nn_academy_lab_orientation_v1';
const LAB_PROGRESSION_STORAGE_KEY = 'nn_academy_lab_progression_v1';
const LAB_NOTEBOOKS_STORAGE_KEY = 'nn_academy_lab_notebooks_v1';
const LAB_PANEL_ORDER_KEY = 'nn_academy_panel_order_v1';
const LAB_LARGE_TEXT_KEY = 'nn_academy_large_text_v1';

const DEFAULT_PANEL_ORDER: LabPanelId[] = [
  'learning',
  'experiment',
  'inspection',
  'execution',
  'notebook',
];

const EMPTY_ACADEMY_PROGRESS: AcademyProgressState = {
  lessons: {},
  completedChallenges: [],
  researchReportsCount: 0,
  researchDossier: [],
};

const LAB_LIST: { id: LabId; group: string; label: string }[] = [
  { id: 'ecosystem', group: 'Foundations', label: 'AI Ecosystem' },
  { id: 'math-lab', group: 'Foundations', label: 'Math Playground' },
  { id: 'neuron', group: 'Foundations', label: 'Artificial Neuron' },
  { id: 'network-builder', group: 'Core Networks', label: 'MLP Builder' },
  { id: 'activations', group: 'Core Networks', label: 'Activations' },
  { id: 'forward-prop', group: 'Core Networks', label: 'Forward Pass' },
  { id: 'simulation-engine', group: 'Core Networks', label: 'Simulation Engine' },
  { id: 'loss-lab', group: 'Optimization', label: 'Loss Functions' },
  { id: 'backprop', group: 'Optimization', label: 'Backprop Engine' },
  { id: 'optimizers', group: 'Optimization', label: 'Optimizers 2D' },
  { id: 'training-failure', group: 'Optimization', label: 'Training & Failures' },
  { id: 'debugger-arch-lab', group: 'Optimization', label: 'Debugger & Arch Editor' },
  { id: 'cnn-lab', group: 'Architectures', label: 'CNN Convolution' },
  { id: 'rnn-lab', group: 'Architectures', label: 'RNN & BPTT' },
  { id: 'lstm-lab', group: 'Architectures', label: 'LSTM Cell Gating' },
  { id: 'transformer-lab', group: 'Architectures', label: 'Transformer Attention' },
  { id: 'advanced-arch-lab', group: 'Architectures', label: 'GRU · GNN · VAE · GAN · Diffusion' },
  { id: 'python-lab', group: 'Engineering', label: 'Python Scratch vs PyTorch' },
  { id: 'data-engineering-lab', group: 'Engineering', label: 'Data Engineering & Lineage' },
  { id: 'systems-mlops', group: 'Engineering', label: 'Systems & MLOps' },
  { id: 'hardware-lab', group: 'Engineering', label: 'Hardware & Performance' },
  { id: 'interpretability-lab', group: 'Engineering', label: 'Interpretability & Defense' },
  { id: 'research-lab', group: 'Engineering', label: 'Research & Ablations' },
];

const OPTIMIZATION_VALIDATION_CHECKS = new Set([
  'mlp-xor-minimal',
  'systems-latency-budget',
  'cure-failure-pass',
  'optimizer-converge',
  'backprop-step-reduce',
  'research-ablation-report',
  'mlops-drift-rollback',
  'neuron-and-gate',
]);

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T | null;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export const LaboratoriesHub: React.FC<LaboratoriesHubProps> = ({
  activeLab,
  onSelectLab,
  onSnapshotChange,
  onValidationPass,
  onResearchReport,
  onSaveDossierEntry,
  savedDossier,
  simulationSnapshot = null,
  progress = EMPTY_ACADEMY_PROGRESS,
  onSelectLesson,
  onOpenSearch,
}) => {
  const activeMeta = LAB_LIST.find((l) => l.id === activeLab);
  const profile = useMemo(() => getProgressiveLabProfile(activeLab), [activeLab]);

  const [liveSnapshot, setLiveSnapshot] = useState<SimulationSnapshot | null>(null);
  const [lastExecutionError, setLastExecutionError] = useState<string | null>(null);
  const [restoredCode, setRestoredCode] = useState<string | null>(null);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  const [largeReadingText, setLargeReadingText] = useState<boolean>(() =>
    readJsonStorage<boolean>(LAB_LARGE_TEXT_KEY, false)
  );

  const [panelOrder, setPanelOrder] = useState<LabPanelId[]>(() => {
    const saved = readJsonStorage<LabPanelId[]>(LAB_PANEL_ORDER_KEY, DEFAULT_PANEL_ORDER);
    return Array.isArray(saved) && saved.length === DEFAULT_PANEL_ORDER.length
      ? saved
      : DEFAULT_PANEL_ORDER;
  });

  const [learningMode, setLearningMode] = useState<LabLearningMode>(() => {
    try {
      const saved = localStorage.getItem(LAB_MODE_STORAGE_KEY);
      if (saved === 'learn' || saved === 'guided' || saved === 'engineering' || saved === 'research') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'guided';
  });

  const [orientationDismissedByLab, setOrientationDismissedByLab] = useState<
    Partial<Record<LabId, boolean>>
  >(() => readJsonStorage<Partial<Record<LabId, boolean>>>(LAB_ORIENTATION_STORAGE_KEY, {}));

  const [showOrientationManual, setShowOrientationManual] = useState<boolean | null>(null);

  const [labProgression, setLabProgression] = useState<LabProgressionMap>(() =>
    readJsonStorage<LabProgressionMap>(LAB_PROGRESSION_STORAGE_KEY, {})
  );

  const [notebooksByLab, setNotebooksByLab] = useState<Partial<Record<LabId, LabNotebookEntry>>>(
    () => readJsonStorage<Partial<Record<LabId, LabNotebookEntry>>>(LAB_NOTEBOOKS_STORAGE_KEY, {})
  );

  const activeModeMeta = useMemo(
    () => LEARNING_MODES.find((m) => m.id === learningMode) ?? LEARNING_MODES[1],
    [learningMode]
  );

  const [openPanels, setOpenPanels] = useState<{
    learning: boolean;
    experiment: boolean;
    inspection: boolean;
    execution: boolean;
    notebook: boolean;
  }>(() => ({
    ...activeModeMeta.defaultPanels,
    experiment: true,
    inspection: true,
  }));

  useEffect(() => {
    try {
      localStorage.setItem(LAB_MODE_STORAGE_KEY, learningMode);
    } catch {
      // ignore
    }
  }, [learningMode]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_ORIENTATION_STORAGE_KEY, JSON.stringify(orientationDismissedByLab));
    } catch {
      // ignore
    }
  }, [orientationDismissedByLab]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_PROGRESSION_STORAGE_KEY, JSON.stringify(labProgression));
    } catch {
      // ignore
    }
  }, [labProgression]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_NOTEBOOKS_STORAGE_KEY, JSON.stringify(notebooksByLab));
    } catch {
      // ignore
    }
  }, [notebooksByLab]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_PANEL_ORDER_KEY, JSON.stringify(panelOrder));
    } catch {
      // ignore
    }
  }, [panelOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_LARGE_TEXT_KEY, JSON.stringify(largeReadingText));
    } catch {
      // ignore
    }
  }, [largeReadingText]);

  useEffect(() => {
    setLiveSnapshot((prev) => (prev?.labId === activeLab ? prev : null));
    setShowOrientationManual(null);
    setLastExecutionError(null);
    setRestoredCode(null);
  }, [activeLab]);

  const handleSelectMode = useCallback((nextMode: LabLearningMode) => {
    setLearningMode(nextMode);
    const meta = LEARNING_MODES.find((m) => m.id === nextMode) ?? LEARNING_MODES[1];
    setOpenPanels({
      ...meta.defaultPanels,
      experiment: true,
    });
  }, []);

  const updateEvidence = useCallback(
    (
      labId: LabId,
      patch: Partial<LabDifficultyEvidence>,
      outcome?: { succeeded?: boolean; assisted?: boolean }
    ) => {
      setLabProgression((prev) => {
        const current = prev[labId] ?? DEFAULT_EVIDENCE;
        const currAssist = current.assistance ?? DEFAULT_ASSISTANCE_STATS;
        const nextAssist = outcome
          ? {
              ...currAssist,
              attempts: currAssist.attempts + 1,
              independentSuccesses:
                currAssist.independentSuccesses + (outcome.succeeded && !outcome.assisted ? 1 : 0),
              assistedSuccesses:
                currAssist.assistedSuccesses + (outcome.succeeded && outcome.assisted ? 1 : 0),
            }
          : currAssist;

        const next: LabDifficultyEvidence = {
          ...current,
          ...patch,
          assistance: nextAssist,
        };
        return { ...prev, [labId]: next };
      });
    },
    []
  );

  const handleHintUsed = useCallback((tier: number) => {
    setLabProgression((prev) => {
      const current = prev[activeLab] ?? DEFAULT_EVIDENCE;
      const currAssist = current.assistance ?? DEFAULT_ASSISTANCE_STATS;
      return {
        ...prev,
        [activeLab]: {
          ...current,
          assistance: {
            ...currAssist,
            hintsUsed: currAssist.hintsUsed + 1,
            maxHintLevel: Math.max(currAssist.maxHintLevel, tier),
          },
        },
      };
    });
  }, [activeLab]);

  const baselineSignatureRef = useRef<Partial<Record<LabId, string>>>({});
  const lastLoggedChangeRef = useRef<Partial<Record<LabId, string>>>({});

  const handleSnapshotChange = useCallback(
    (next: SimulationSnapshot) => {
      setLiveSnapshot(next);
      onSnapshotChange(next);

      const sig = `${next.selectedComponent}|${JSON.stringify(next.summaryMetrics)}`;
      const baseline = baselineSignatureRef.current[next.labId];
      if (!baseline) {
        baselineSignatureRef.current[next.labId] = sig;
        return;
      }

      if (sig !== baseline && lastLoggedChangeRef.current[next.labId] !== sig) {
        lastLoggedChangeRef.current[next.labId] = sig;
        updateEvidence(next.labId, { exploration: true });

        const metricsSummary = Object.entries(next.summaryMetrics)
          .slice(0, 4)
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(', ');
        const logEntry = `${next.selectedComponent}: ${metricsSummary}`;

        setNotebooksByLab((prev) => {
          const existing = prev[next.labId] ?? createDefaultNotebookEntry(next.labId, next);
          if (existing.parametersChanged[existing.parametersChanged.length - 1] === logEntry) {
            return prev;
          }
          return {
            ...prev,
            [next.labId]: {
              ...existing,
              parametersChanged: [...existing.parametersChanged, logEntry].slice(-20),
              updatedAt: new Date().toISOString(),
            },
          };
        });
      }
    },
    [onSnapshotChange, updateEvidence]
  );

  const handleLabValidationPass = useCallback(
    (checkType: string) => {
      onValidationPass(checkType);
      if (OPTIMIZATION_VALIDATION_CHECKS.has(checkType)) {
        updateEvidence(activeLab, { optimization: true }, { succeeded: true, assisted: false });
      }
      if (checkType === 'cure-failure-pass') {
        updateEvidence(activeLab, { debugging: true }, { succeeded: true, assisted: false });
      }
    },
    [activeLab, onValidationPass, updateEvidence]
  );

  const effectiveSnapshot =
    liveSnapshot?.labId === activeLab
      ? liveSnapshot
      : simulationSnapshot?.labId === activeLab
        ? simulationSnapshot
        : null;

  const resolvedArchitecture = useMemo(
    () => resolveLabArchitecture(activeLab, effectiveSnapshot),
    [activeLab, effectiveSnapshot]
  );

  const activeEvidence: LabDifficultyEvidence = labProgression[activeLab] ?? DEFAULT_EVIDENCE;
  const verifiedCount = countVerifiedLevels(activeEvidence);
  const highestDifficulty = getHighestUnlockedDifficulty(activeEvidence);

  const activeNotebook: LabNotebookEntry = useMemo(
    () => notebooksByLab[activeLab] ?? createDefaultNotebookEntry(activeLab, effectiveSnapshot),
    [activeLab, notebooksByLab, effectiveSnapshot]
  );

  const orientationVisible =
    showOrientationManual !== null
      ? showOrientationManual
      : !orientationDismissedByLab[activeLab];

  const handleCompleteOrientation = () => {
    updateEvidence(activeLab, { foundation: true }, { succeeded: true, assisted: false });
    setOrientationDismissedByLab((prev) => ({ ...prev, [activeLab]: true }));
    setShowOrientationManual(false);
  };

  const handleSkipOrientation = () => {
    setOrientationDismissedByLab((prev) => ({ ...prev, [activeLab]: true }));
    setShowOrientationManual(false);
  };

  const handleNotebookChange = useCallback(
    (next: LabNotebookEntry) => {
      setNotebooksByLab((prev) => ({ ...prev, [activeLab]: next }));
    },
    [activeLab]
  );

  const handleRecordRun = useCallback(
    (run: LabExperimentRun) => {
      setNotebooksByLab((prev) => {
        const existing = prev[activeLab] ?? createDefaultNotebookEntry(activeLab, effectiveSnapshot);
        const existingRuns = existing.runs ?? [];
        const predictionLine = run.prediction ? run.prediction : existing.prediction ?? '';
        const resLine = `${run.executionEnvironment}: ${run.actualResult}`;
        return {
          ...prev,
          [activeLab]: {
            ...existing,
            prediction: predictionLine,
            numericalResults: existing.numericalResults
              ? `${existing.numericalResults}\n${resLine}`
              : resLine,
            runs: [run, ...existingRuns].slice(0, 20),
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [activeLab, effectiveSnapshot]
  );

  const handleReportExecutionError = useCallback(
    (err: string | null) => {
      setLastExecutionError(err);
      if (err) {
        setNotebooksByLab((prev) => {
          const existing = prev[activeLab] ?? createDefaultNotebookEntry(activeLab, effectiveSnapshot);
          const firstLine = err.split('\n')[0]?.trim() ?? err;
          if (existing.errorsEncountered.includes(firstLine)) return prev;
          return {
            ...prev,
            [activeLab]: {
              ...existing,
              errorsEncountered: existing.errorsEncountered
                ? `${existing.errorsEncountered}\n${firstLine}`
                : firstLine,
              updatedAt: new Date().toISOString(),
            },
          };
        });
      }
    },
    [activeLab, effectiveSnapshot]
  );

  const movePanel = (panelId: LabPanelId, direction: -1 | 1) => {
    setPanelOrder((prev) => {
      const idx = prev.indexOf(panelId);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  };

  const handleRestoreCodeSnapshot = useCallback((code: string) => {
    setRestoredCode(code);
    setOpenPanels((p) => ({ ...p, execution: true }));
  }, []);

  const renderPanelById = (panelId: LabPanelId, idx: number) => {
    const canMoveUp = idx > 0;
    const canMoveDown = idx < panelOrder.length - 1;

    if (panelId === 'learning') {
      return (
        <CollapsibleLabPanel
          key="learning"
          title="1. Learning, Terminology & Guided Experiment"
          subtitle={`${profile.labName} · Problem context, symbol breakdowns, predict-before-execute & 5-tier hints`}
          isOpen={openPanels.learning}
          onToggle={() => setOpenPanels((p) => ({ ...p, learning: !p.learning }))}
          icon={<BookOpen className="w-4 h-4" />}
          rightMeta={
            activeEvidence.application
              ? 'Level 1 & 3 Verified'
              : activeEvidence.foundation
                ? 'Level 1 Verified'
                : 'Mode 1–2 Focus'
          }
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMoveUp={() => movePanel('learning', -1)}
          onMoveDown={() => movePanel('learning', 1)}
        >
          <LearningAndGuidedPanel
            labId={activeLab}
            mode={learningMode}
            difficultyLevel={highestDifficulty.level}
            snapshot={effectiveSnapshot}
            lastError={lastExecutionError}
            evidence={activeEvidence}
            onUnlockFoundation={() =>
              updateEvidence(activeLab, { foundation: true }, { succeeded: true, assisted: false })
            }
            onPassGuidedExperiment={(wasAssisted) =>
              updateEvidence(activeLab, { application: true }, { succeeded: true, assisted: wasAssisted })
            }
            onHintUsed={handleHintUsed}
            onRecordRun={handleRecordRun}
            onOpenGlossary={() => setGlossaryOpen(true)}
          />
        </CollapsibleLabPanel>
      );
    }

    if (panelId === 'experiment') {
      return (
        <CollapsibleLabPanel
          key="experiment"
          title="2. Interactive Experiment Simulator"
          subtitle="Real-time mathematical simulator executing directly from your weights, kernels, and hyperparameters"
          isOpen={openPanels.experiment}
          onToggle={() => setOpenPanels((p) => ({ ...p, experiment: !p.experiment }))}
          icon={<FlaskConical className="w-4 h-4" />}
          rightMeta={
            activeEvidence.exploration ? 'Level 2 Exploration Verified' : 'BROWSER JS SIMULATION'
          }
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMoveUp={() => movePanel('experiment', -1)}
          onMoveDown={() => movePanel('experiment', 1)}
        >
          <LabRouter
            labId={activeLab}
            onSnapshotChange={handleSnapshotChange}
            onValidationPass={handleLabValidationPass}
            onResearchReport={onResearchReport}
            onSaveDossierEntry={onSaveDossierEntry}
            savedDossier={savedDossier}
            showEmbeddedPerfMetrics={false}
          />
        </CollapsibleLabPanel>
      );
    }

    if (panelId === 'inspection') {
      return (
        <CollapsibleLabPanel
          key="inspection"
          title="3. Computational Inspection & Complexity Telemetry"
          subtitle="Tensor shapes, parameter counts, FLOPs per pass, activation memory & intermediate state values"
          isOpen={openPanels.inspection}
          onToggle={() => setOpenPanels((p) => ({ ...p, inspection: !p.inspection }))}
          icon={<Activity className="w-4 h-4" />}
          rightMeta={
            resolvedArchitecture.source === 'live-snapshot'
              ? 'LIVE ARCHITECTURE PARSE'
              : 'BASELINE TOPOLOGY'
          }
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMoveUp={() => movePanel('inspection', -1)}
          onMoveDown={() => movePanel('inspection', 1)}
        >
          <InspectionPanel
            labId={activeLab}
            labTitle={activeMeta?.label ?? activeLab}
            architectureLayers={resolvedArchitecture.layers}
            topologyLabel={resolvedArchitecture.topologyLabel}
            defaultBatchSize={resolvedArchitecture.defaultBatchSize}
            sourceLabel={
              resolvedArchitecture.source === 'live-snapshot'
                ? 'LIVE ARCHITECTURE PARSE'
                : 'BASELINE TOPOLOGY'
            }
            snapshot={effectiveSnapshot}
          />
        </CollapsibleLabPanel>
      );
    }

    if (panelId === 'execution') {
      return (
        <CollapsibleLabPanel
          key="execution"
          title="4. Practical Engineering Challenge & Isolated Python Execution"
          subtitle="Preconfigured server Python 3.11 worker, starter NumPy/PyTorch templates, buggy code debugging & error recovery"
          isOpen={openPanels.execution}
          onToggle={() => setOpenPanels((p) => ({ ...p, execution: !p.execution }))}
          icon={<Code2 className="w-4 h-4" />}
          rightMeta={
            activeEvidence.implementation && activeEvidence.debugging
              ? 'Level 4 & 5 Verified'
              : activeEvidence.implementation
                ? 'Level 4 Verified'
                : 'Server Python 3.11'
          }
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMoveUp={() => movePanel('execution', -1)}
          onMoveDown={() => movePanel('execution', 1)}
        >
          <ExecutionAndChallengePanel
            labId={activeLab}
            evidence={activeEvidence}
            restoredCode={restoredCode}
            onUnlockImplementation={(wasAssisted) =>
              updateEvidence(activeLab, { implementation: true }, { succeeded: true, assisted: wasAssisted })
            }
            onUnlockDebugging={(wasAssisted) =>
              updateEvidence(activeLab, { debugging: true }, { succeeded: true, assisted: wasAssisted })
            }
            onHintUsed={handleHintUsed}
            onReportError={handleReportExecutionError}
            onRecordRun={handleRecordRun}
          />
        </CollapsibleLabPanel>
      );
    }

    return (
      <CollapsibleLabPanel
        key="notebook"
        title="5. Scientific Laboratory Notebook & Run Comparison"
        subtitle="13-field research notebook, immutable run history, side-by-side run comparison & Markdown/JSON export"
        isOpen={openPanels.notebook}
        onToggle={() => setOpenPanels((p) => ({ ...p, notebook: !p.notebook }))}
        icon={<FileText className="w-4 h-4" />}
        rightMeta={`${(activeNotebook.runs ?? []).length} runs · ${activeNotebook.parametersChanged.length} edits`}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMoveUp={() => movePanel('notebook', -1)}
        onMoveDown={() => movePanel('notebook', 1)}
      >
        <NotebookPanel
          labId={activeLab}
          notebook={activeNotebook}
          snapshot={effectiveSnapshot}
          onChangeNotebook={handleNotebookChange}
          onRestoreCodeSnapshot={handleRestoreCodeSnapshot}
          onVerifyResearchMilestone={() => {
            updateEvidence(activeLab, { research: true }, { succeeded: true, assisted: false });
            onResearchReport();
          }}
          researchVerified={activeEvidence.research}
        />
      </CollapsibleLabPanel>
    );
  };

  return (
    <div
      className={`max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5 ${
        largeReadingText ? 'text-[15px] leading-relaxed' : ''
      }`}
    >
      {/* 1. Unified Laboratory Header, Mode Selector & Accessibility Controls */}
      <div className="studio-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--muted)] tabular-nums">
              <span className="font-semibold text-[var(--teal)]">
                {`${activeMeta?.group ?? 'Laboratory'} · ${profile.labName}`}
              </span>
              <span>·</span>
              <span>{activeModeMeta.label}</span>
              <span>·</span>
              <span>{`Level ${highestDifficulty.level}: ${highestDifficulty.name} (${verifiedCount}/7 verified)`}</span>
              <span>·</span>
              <span className="text-[var(--emerald)]">
                {`Notebook Saved ${activeNotebook.updatedAt.slice(11, 16)} UTC`}
              </span>
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--ink)]">
              Interactive Engineering Laboratories
            </h1>
            <p className="text-sm text-[var(--muted)]">
              Progress smoothly from contextual first principles and prediction-before-execution experiments to inspected computation, isolated Python debugging, and reproducible research.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLargeReadingText((v) => !v)}
              aria-pressed={largeReadingText}
              className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Type className="w-3.5 h-3.5 text-[var(--ink-2)]" />
              {largeReadingText ? 'Text Scale: Large' : 'Text Scale: Standard'}
            </button>
            <button
              type="button"
              onClick={() => setShowOrientationManual((prev) => !(prev ?? orientationVisible))}
              className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--teal)]" />
              {orientationVisible ? 'Hide Orientation' : 'Orientation (10 Steps)'}
            </button>
            <button
              type="button"
              onClick={() => setGlossaryOpen(true)}
              className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[var(--violet)]" />
              Glossary
            </button>
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                Quick Search
              </button>
            )}
          </div>
        </div>

        {/* Four Progressive Learning Modes */}
        <div
          role="group"
          aria-label="Progressive Learning Mode Selector"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-3 border-t border-[var(--line)]"
        >
          {LEARNING_MODES.map((m) => {
            const active = learningMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectMode(m.id)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--pop-bg)] text-[var(--ink)]'
                    : 'border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink-2)] hover:border-[var(--ink)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold">{m.label}</span>
                  <span className="font-mono text-[10px] text-[var(--muted)]">{m.audience}</span>
                </div>
                <p className="text-[11px] text-[var(--muted)] mt-1 leading-snug">{m.summary}</p>
              </button>
            );
          })}
        </div>

        {/* 22-Laboratory Switcher */}
        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-[var(--line)]">
          {LAB_LIST.map((item) => {
            const active = activeLab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectLab(item.id)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Interactive 10-Point Laboratory Orientation */}
      {orientationVisible && (
        <LabOrientationCard
          labId={activeLab}
          onComplete={handleCompleteOrientation}
          onSkip={handleSkipOrientation}
        />
      )}

      {/* 3. Reorderable & Collapsible 5 Workspace Panels (Learning, Experiment, Inspection, Execution, Notebook) */}
      {panelOrder.map((panelId, idx) => renderPanelById(panelId, idx))}

      {/* 4. Assessment, 7-Level Competence Progression & Adaptive Recommendations */}
      <AssessmentAndProgressionPanel
        labId={activeLab}
        progress={progress}
        labProgression={labProgression}
        evidence={activeEvidence}
        onSelectMode={handleSelectMode}
        onSelectLab={onSelectLab}
        onSelectLesson={onSelectLesson}
      />

      <GlossaryModal
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        activeLab={activeLab}
      />
    </div>
  );
};
