import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Cpu,
  Download,
  GitCompare,
  Layers,
  Lightbulb,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  SkipForward,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AcademyProgressState,
  ArchitectureLayerSummary,
  DifficultyLevelNumber,
  GlossaryTermEntry,
  LabDifficultyEvidence,
  LabExperimentRun,
  LabId,
  LabLearningMode,
  LabNotebookEntry,
  LabProgressionMap,
  SimulationSnapshot,
} from '../../types/academy';
import { getGlossaryTermsForLab } from '../../engine/glossary';
import {
  AdaptiveRecommendation,
  DIFFICULTY_LEVELS,
  PracticalEvaluationReport,
  PredictionEvaluationResult,
  buildContextualAssistantReply,
  compareExperimentRuns,
  computeAdaptiveRecommendations,
  evaluatePracticalCodeSubmission,
  evaluatePredictionBeforeExecution,
  generateLabPythonTemplate,
  generateReassessmentInstance,
  getAssistanceStats,
  getProgressiveLabProfile,
  normalizeFiveTierHints,
  runGuidedExperimentCalculation,
  translateExecutionError,
} from '../../engine/progressiveLab';
import { PerformanceMetricsDashboard } from './PerformanceMetricsDashboard';
import { useAuth } from '../../contexts/AuthContext';

/* ------------------------------------------------------------------ */
/* 1. Interactive 10-Point Laboratory Orientation                     */
/* ------------------------------------------------------------------ */

interface LabOrientationCardProps {
  labId: LabId;
  onComplete: () => void;
  onSkip: () => void;
}

export const LabOrientationCard: React.FC<LabOrientationCardProps> = ({
  labId,
  onComplete,
  onSkip,
}) => {
  const profile = useMemo(() => getProgressiveLabProfile(labId), [labId]);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    setStepIdx(0);
  }, [labId]);

  const steps = useMemo(
    () => [
      {
        title: '1. What This Laboratory Teaches & Goal',
        body: profile.coreGoal,
      },
      {
        title: '2. Problem Investigated',
        body: profile.orientation.problemInvestigated,
      },
      {
        title: '3. What You Will Build',
        body: profile.orientation.whatYouBuild,
      },
      {
        title: '4. Where Explanations & Terminology Appear',
        body: profile.orientation.whereExplanationsAppear ?? 'Panel 1 contains context, symbol breakdowns, and interactive terminology cards.',
      },
      {
        title: '5. Visible Components & Experiment Configuration',
        body: `Visible: ${profile.orientation.visibleComponents.join(' · ')}. Adjustable: ${profile.orientation.whatCanBeChanged.join(' · ')}.`,
      },
      {
        title: '6. How Execution & Live Results Work',
        body: `${profile.orientation.howExecutionWorks ?? ''} ${profile.orientation.whatHappensOnChange}`,
      },
      {
        title: '7. How to Inspect Internal Computations',
        body: profile.orientation.howInspectionWorks ?? 'Expand the Inspection Panel to examine live tensor shapes, weights, FLOPs, and intermediate activations.',
      },
      {
        title: '8. How the 5-Level Hint System Works',
        body: profile.orientation.howHintsWork ?? 'Hints escalate from conceptual cues to guided steps, worked examples, and full verified solutions.',
      },
      {
        title: '9. Saving Progress & Laboratory Notebook',
        body: profile.orientation.howToSaveProgress ?? 'Progress, predictions, and run histories auto-save locally with Markdown/JSON export.',
      },
      {
        title: '10. Resetting Experiments & Core Discovery',
        body: `${profile.orientation.howToReset} Key discovery target: ${profile.orientation.whatToDiscover}`,
      },
    ],
    [profile]
  );

  const active = steps[stepIdx] ?? steps[0];

  return (
    <section
      aria-label="Laboratory Orientation"
      className="studio-card p-5 space-y-4 border-[var(--teal)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-[var(--teal)] shrink-0" />
          <h2 className="font-display text-sm font-bold text-[var(--ink)]">
            {`Laboratory Orientation · ${profile.labName}`}
          </h2>
          <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
            {`Step ${stepIdx + 1} / ${steps.length}`}
          </span>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] whitespace-nowrap shrink-0"
        >
          <SkipForward className="w-3.5 h-3.5" />
          Skip Orientation
        </button>
      </div>

      <div className="studio-card-inset p-4 space-y-2">
        <div className="font-display text-xs font-bold text-[var(--teal)]">
          {active.title}
        </div>
        <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed">
          {active.body}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {steps.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={`Orientation step ${idx + 1}`}
              className={`px-2 py-1 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                idx === stepIdx ? 'btn-pop' : 'btn-studio text-[var(--muted)]'
              }`}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {stepIdx > 0 && (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="btn-studio px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Previous
            </button>
          )}
          {stepIdx < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
              className="btn-pop px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              Next Step
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Complete Orientation
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* 2. Collapsible + Reorderable Unified Panel Wrapper                 */
/* ------------------------------------------------------------------ */

interface CollapsibleLabPanelProps {
  title: string;
  subtitle: string;
  isOpen: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
  rightMeta?: string;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  children: React.ReactNode;
}

export const CollapsibleLabPanel: React.FC<CollapsibleLabPanelProps> = ({
  title,
  subtitle,
  isOpen,
  onToggle,
  icon,
  rightMeta,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  children,
}) => {
  return (
    <section className="studio-card overflow-hidden">
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-[var(--sheet)]">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:opacity-90 transition-opacity"
        >
          <span className="text-[var(--teal)] shrink-0">{icon}</span>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[var(--ink)]">{title}</div>
            <div className="text-[11px] text-[var(--muted)] truncate">{subtitle}</div>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {rightMeta && (
            <span className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums hidden sm:inline">
              {rightMeta}
            </span>
          )}
          {(onMoveUp || onMoveDown) && (
            <div className="flex items-center gap-1" role="group" aria-label={`Reorder ${title}`}>
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                aria-label={`Move ${title} up`}
                className="btn-studio p-1 text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-35"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                aria-label={`Move ${title} down`}
                className="btn-studio p-1 text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-35"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] whitespace-nowrap shrink-0 px-1.5 py-1"
          >
            {isOpen ? (
              <>
                Collapse <ChevronUp className="w-4 h-4" />
              </>
            ) : (
              <>
                Expand <ChevronDown className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
      {isOpen && (
        <div className="p-5 border-t border-[var(--line)] space-y-4">
          {children}
        </div>
      )}
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* 3. Learning, Symbol Breakdown, Prediction-First & 5-Tier Hints     */
/* ------------------------------------------------------------------ */

interface LearningAndGuidedPanelProps {
  labId: LabId;
  mode: LabLearningMode;
  difficultyLevel: DifficultyLevelNumber;
  snapshot: SimulationSnapshot | null;
  lastError: string | null;
  evidence: LabDifficultyEvidence;
  onUnlockFoundation: () => void;
  onPassGuidedExperiment: (wasAssisted: boolean) => void;
  onHintUsed: (tier: number) => void;
  onRecordRun?: (run: LabExperimentRun) => void;
  onOpenGlossary: () => void;
}

export const LearningAndGuidedPanel: React.FC<LearningAndGuidedPanelProps> = ({
  labId,
  mode,
  difficultyLevel,
  snapshot,
  lastError,
  evidence,
  onUnlockFoundation,
  onPassGuidedExperiment,
  onHintUsed,
  onRecordRun,
  onOpenGlossary,
}) => {
  const profile = useMemo(() => getProgressiveLabProfile(labId), [labId]);
  const fiveHints = useMemo(
    () => normalizeFiveTierHints(profile.guidedExperiment.hints),
    [profile]
  );
  const labTerms = useMemo(() => getGlossaryTermsForLab(labId), [labId]);
  const [selectedTerm, setSelectedTerm] = useState<GlossaryTermEntry | null>(
    () => labTerms[0] ?? null
  );
  const [hoveredTermId, setHoveredTermId] = useState<string | null>(null);

  const [instanceIdx, setInstanceIdx] = useState(0);
  const [paramValues, setParamValues] = useState<Record<string, number>>(() =>
    generateReassessmentInstance(labId, 0)
  );
  const [predictedText, setPredictedText] = useState('');
  const [predictionExecuted, setPredictionExecuted] = useState(false);
  const [predictionEval, setPredictionEval] = useState<PredictionEvaluationResult | null>(null);

  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hintTier, setHintTier] = useState<number>(0);
  const [assistantQuestion, setAssistantQuestion] = useState('');
  const [assistantReply, setAssistantReply] = useState<string | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);

  useEffect(() => {
    setInstanceIdx(0);
    setParamValues(generateReassessmentInstance(labId, 0));
    setPredictedText('');
    setPredictionExecuted(false);
    setPredictionEval(null);
    setSelectedOption(null);
    setHintTier(0);
    setAssistantReply(null);
    setSelectedTerm(labTerms[0] ?? null);
  }, [labId, profile, labTerms]);

  const calcResult = useMemo(
    () => runGuidedExperimentCalculation(labId, paramValues),
    [labId, paramValues]
  );

  const hoveredTerm = labTerms.find((t) => t.id === hoveredTermId) ?? null;

  const handleRevealHint = () => {
    const nextTier = Math.min(5, hintTier + 1);
    setHintTier(nextTier);
    onHintUsed(nextTier);
  };

  const handleParamChange = (key: string, val: number) => {
    setParamValues((prev) => ({ ...prev, [key]: val }));
    // Require fresh prediction & execution whenever parameters change so prediction-before-execution remains genuine
    setPredictionExecuted(false);
    setPredictionEval(null);
  };

  const handlePredictAndExecute = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(predictedText);
    const evalResult = evaluatePredictionBeforeExecution(
      labId,
      paramValues,
      Number.isFinite(parsed) ? parsed : 0
    );
    setPredictionExecuted(true);
    setPredictionEval(evalResult);

    if (onRecordRun) {
      onRecordRun({
        runId: `guided-${labId}-${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        executionEnvironment: 'BROWSER JS SIMULATION',
        seed: instanceIdx,
        configurationSummary: Object.entries(paramValues)
          .map(([k, v]) => `${k}=${v}`)
          .join(', '),
        prediction: Number.isFinite(parsed) ? `${parsed}` : 'Skipped',
        actualResult: `${evalResult.actual.toFixed(4)} (${evalResult.label})`,
        metrics: {
          predicted: Number.isFinite(parsed) ? parsed : 0,
          actual: Number(evalResult.actual.toFixed(4)),
          absDelta: Number(evalResult.absError.toFixed(4)),
        },
        status: evalResult.matched ? 'PASSED' : 'RECORDED',
      });
    }
  };

  const handleNewInstance = () => {
    const nextAttempt = instanceIdx + 1;
    setInstanceIdx(nextAttempt);
    setParamValues(generateReassessmentInstance(labId, nextAttempt));
    setPredictedText('');
    setPredictionExecuted(false);
    setPredictionEval(null);
    setSelectedOption(null);
  };

  const handleSelectAnswer = (idx: number) => {
    setSelectedOption(idx);
    if (idx === profile.guidedExperiment.question.correctIndex) {
      onPassGuidedExperiment(hintTier > 0);
    }
  };

  const handleAskAssistant = async (e: React.FormEvent, useRemoteIfAvailable = false) => {
    e.preventDefault();
    if (!assistantQuestion.trim()) return;

    const localReply = buildContextualAssistantReply({
      labId,
      mode,
      difficultyLevel,
      snapshot,
      lastError,
      question: assistantQuestion,
    });
    setAssistantReply(localReply);

    if (useRemoteIfAvailable) {
      setCoachLoading(true);
      try {
        const resp = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: `[Mode: ${mode}, Level: ${difficultyLevel}/7, Lab: ${profile.labName}] ${assistantQuestion}`,
            lessonTitle: `${profile.labName} (Mode: ${mode})`,
            levelTitle: `Difficulty Level ${difficultyLevel}`,
            simulationSnapshot: snapshot ?? {
              labId,
              title: profile.labName,
              selectedComponent: 'Guided Parameters',
              summaryMetrics: paramValues,
            },
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.answer) {
            setAssistantReply(
              `${localReply}\n\n[REMOTE AI TUTOR RESPONSE]\n${String(data.answer)}`
            );
          }
        }
      } catch {
        // Fallback already shown cleanly
      } finally {
        setCoachLoading(false);
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Context Before Terminology + Mechanism Before Abstraction */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 studio-card-inset p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Context &amp; Internal Mechanism
            </h3>
            {evidence.foundation && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--emerald)]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Level 1 Verified
              </span>
            )}
          </div>

          <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed">
            <strong>Problem Context:</strong> {profile.guidedExperiment.contextProblem}
          </p>

          {profile.guidedExperiment.mechanismSteps && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[var(--ink-2)]">
                Step-by-Step Internal Mechanism:
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-[var(--ink-2)]">
                {profile.guidedExperiment.mechanismSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {/* Mathematical Symbol-by-Symbol Breakdown (Section 7.2) */}
          <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--ink)]">
                {profile.guidedExperiment.formulaLatex}
              </span>
              <span className="font-mono text-[10px] text-[var(--teal)]">
                SYMBOL BREAKDOWN
              </span>
            </div>
            <div className="space-y-1">
              {profile.guidedExperiment.equationSymbols?.map((sym) => (
                <div
                  key={sym.symbol}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-1 text-[11px] border-t border-[var(--line-soft)] pt-1"
                >
                  <span className="sm:col-span-2 font-mono font-bold text-[var(--teal)]">
                    {sym.symbol}
                  </span>
                  <span className="sm:col-span-4 font-semibold text-[var(--ink)]">
                    {sym.name}
                  </span>
                  <span className="sm:col-span-6 text-[var(--ink-2)]">
                    {sym.role}
                    {sym.operation ? ` (${sym.operation})` : ''}
                  </span>
                </div>
              ))}
            </div>
            {profile.guidedExperiment.equationAssumptions && (
              <div className="text-[11px] text-[var(--muted)] border-t border-[var(--line-soft)] pt-1">
                <strong>Assumptions &amp; Meaning:</strong>{' '}
                {profile.guidedExperiment.equationAssumptions}{' '}
                {profile.guidedExperiment.equationInterpretation}
              </div>
            )}
          </div>

          {!evidence.foundation && (
            <button
              type="button"
              onClick={onUnlockFoundation}
              className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Confirm Conceptual Foundation (Unlock Level 1)
            </button>
          )}
        </div>

        {/* Interactive Terminology Layer (Hover Preview + Click-to-Expand) */}
        <div className="lg:col-span-6 studio-card-inset p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Contextual Terminology (Hover or Click)
            </h3>
            <button
              type="button"
              onClick={onOpenGlossary}
              className="text-[11px] font-semibold text-[var(--teal)] hover:underline whitespace-nowrap shrink-0"
            >
              Open Full Glossary
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 relative">
            {labTerms.map((term) => {
              const active = selectedTerm?.id === term.id;
              return (
                <button
                  key={term.id}
                  type="button"
                  title={term.beginnerExplanation}
                  onMouseEnter={() => setHoveredTermId(term.id)}
                  onMouseLeave={() => setHoveredTermId(null)}
                  onClick={() => setSelectedTerm(term)}
                  className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    active ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
                  }`}
                >
                  {term.symbol ? `${term.term} (${term.symbol})` : term.term}
                </button>
              );
            })}
          </div>

          {hoveredTerm && hoveredTerm.id !== selectedTerm?.id && (
            <div className="p-2 rounded bg-[var(--paper-2)] border border-[var(--line)] text-[11px] text-[var(--ink-2)]">
              <strong>{hoveredTerm.term}:</strong> {hoveredTerm.beginnerExplanation}
            </div>
          )}

          {selectedTerm && (
            <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1.5 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display font-bold text-[var(--ink)]">
                  {selectedTerm.term}
                </span>
                {selectedTerm.symbol && (
                  <span className="font-mono text-[11px] text-[var(--teal)]">
                    {selectedTerm.symbol}
                  </span>
                )}
              </div>
              <p className="text-[var(--ink)]">{selectedTerm.beginnerExplanation}</p>
              {selectedTerm.whyItMatters && (
                <p className="text-[11px] text-[var(--ink-2)]">
                  <strong>Why it matters:</strong> {selectedTerm.whyItMatters}
                </p>
              )}
              <p className="text-[11px] text-[var(--ink-2)]">
                <strong>Analogy (Intuition only):</strong> {selectedTerm.analogy}
              </p>
              <div className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                <strong>Notation:</strong> {selectedTerm.mathNotation} · {selectedTerm.visualExample}
              </div>
              {selectedTerm.relatedConcepts && selectedTerm.relatedConcepts.length > 0 && (
                <div className="text-[11px] text-[var(--muted)]">
                  <strong>Related:</strong> {selectedTerm.relatedConcepts.join(', ')}
                </div>
              )}
              <p className="text-[11px] text-[var(--muted)] border-t border-[var(--line-soft)] pt-1">
                <strong>Technical Definition:</strong> {selectedTerm.technicalDefinition}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Live Engine-Powered Guided Experiment with Prediction-Before-Execution */}
      <div className="studio-card-inset p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
          <div>
            <div className="text-[11px] font-mono font-semibold text-[var(--teal)]">
              {`GUIDED EXPERIMENT · ${profile.guidedExperiment.executionEnvironmentLabel ?? 'BROWSER JS SIMULATION'} · INSTANCE #${instanceIdx + 1}`}
            </div>
            <h3 className="font-display text-sm font-bold text-[var(--ink)]">
              {profile.guidedExperiment.title}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {evidence.application && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--emerald)]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {`Level 3 Verified${hintTier === 0 ? ' (Independent)' : ' (Assisted)'}`}
              </span>
            )}
            <button
              type="button"
              onClick={handleNewInstance}
              className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              New Problem Instance
            </button>
          </div>
        </div>

        <p className="text-xs text-[var(--ink-2)]">
          <strong>Objective:</strong> {profile.guidedExperiment.objective}{' '}
          <strong>Task:</strong> {profile.guidedExperiment.taskInstruction}
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Interactive Parameters */}
          <div className="lg:col-span-5 space-y-3">
            {profile.guidedExperiment.params.map((p) => (
              <div key={p.key} className="space-y-1">
                <div className="flex justify-between text-xs font-mono tabular-nums">
                  <span className="text-[var(--ink-2)]">{p.label}</span>
                  <span className="font-bold text-[var(--ink)]">
                    {(paramValues[p.key] ?? p.defaultValue).toFixed(p.step < 1 ? 2 : 0)}
                  </span>
                </div>
                <input
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={paramValues[p.key] ?? p.defaultValue}
                  onChange={(e) => handleParamChange(p.key, parseFloat(e.target.value))}
                  aria-label={p.label}
                  className="w-full accent-[var(--teal)] cursor-pointer"
                />
              </div>
            ))}

            {/* Step 1: Prediction Before Execution (FR-026) */}
            <form
              onSubmit={handlePredictAndExecute}
              className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-2"
            >
              <label className="block text-xs font-semibold text-[var(--ink)]">
                {`Predict Before Executing (${calcResult.primaryUnit}):`}
              </label>
              <p className="text-[11px] text-[var(--muted)]">
                {profile.guidedExperiment.predictionPrompt}
              </p>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="any"
                  value={predictedText}
                  onChange={(e) => setPredictedText(e.target.value)}
                  placeholder={`e.g. ${calcResult.primaryNumber.toFixed(1)}`}
                  aria-label="Prediction before execution"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                />
                <button
                  type="submit"
                  className="btn-pop px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  Predict &amp; Execute
                </button>
              </div>
            </form>
          </div>

          {/* Step 2: Live Calculated Output + Prediction vs Actual Comparison */}
          <div className="lg:col-span-7 p-3.5 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-3 font-mono tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
              <span>{`Formula: ${profile.guidedExperiment.formulaLatex}`}</span>
              <span>{predictionExecuted ? 'PREDICTION LOGGED' : 'LIVE ENGINE STATE'}</span>
            </div>
            <div className="text-sm font-bold text-[var(--ink)]">
              {calcResult.summaryFormula}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {calcResult.computedValues.map((cv) => (
                <div
                  key={cv.label}
                  className="p-2 rounded bg-[var(--card-2)] border border-[var(--line-soft)] text-xs"
                >
                  <div className="text-[10px] font-sans text-[var(--muted)]">{cv.label}</div>
                  <div className="font-bold text-[var(--teal)]">{cv.value}</div>
                </div>
              ))}
            </div>

            {predictionEval && (
              <div
                className={`p-3 rounded-lg border font-sans text-xs space-y-1.5 ${
                  predictionEval.matched
                    ? 'border-[var(--emerald)] bg-[var(--emerald-soft)]/50'
                    : 'border-[var(--amber)] bg-[var(--amber-soft)]/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-bold">
                  <span>{`Predicted: ${predictionEval.predicted.toFixed(3)}`}</span>
                  <span>{`Actual: ${predictionEval.actual.toFixed(3)}`}</span>
                  <span>{`Delta: ${predictionEval.signedDelta >= 0 ? '+' : ''}${predictionEval.signedDelta.toFixed(3)}`}</span>
                </div>
                <p className="text-[11px] text-[var(--ink)]">
                  {predictionEval.reasonExplanation}
                </p>
              </div>
            )}

            <div className="font-sans text-[11px] text-[var(--ink-2)]">{calcResult.deltaNote}</div>
          </div>
        </div>

        {/* Row 3: Experiment Reasoning Check + 5-Level Progressive Hints & Learning Coach */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-[var(--line)]">
          <div className="lg:col-span-6 space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ink)]">
              {`Reasoning Check: ${profile.guidedExperiment.question.prompt}`}
            </div>
            <div className="space-y-1.5">
              {profile.guidedExperiment.question.options.map((opt, idx) => {
                const chosen = selectedOption === idx;
                const isCorrect = idx === profile.guidedExperiment.question.correctIndex;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelectAnswer(idx)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                      chosen
                        ? isCorrect
                          ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--ink)] font-semibold'
                          : 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--ink)]'
                        : 'border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink-2)] hover:border-[var(--ink)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {selectedOption !== null && (
              <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] text-xs space-y-1">
                <div
                  className={`font-semibold ${
                    selectedOption === profile.guidedExperiment.question.correctIndex
                      ? 'text-[var(--emerald)]'
                      : 'text-[var(--amber)]'
                  }`}
                >
                  {profile.guidedExperiment.question.optionFeedback[selectedOption]}
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  <strong>Scientific note:</strong>{' '}
                  {profile.guidedExperiment.question.scientificNote}
                </p>
              </div>
            )}
          </div>

          {/* 5-Level Progressive Hint Ladder + Context-Aware AI Coach */}
          <div className="lg:col-span-6 space-y-3">
            <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-[var(--ink)]">
                  <Lightbulb className="w-3.5 h-3.5 text-[var(--amber)]" />
                  Progressive Hint Ladder (5 Tiers)
                </span>
                <button
                  type="button"
                  onClick={handleRevealHint}
                  disabled={hintTier >= 5}
                  className="btn-studio px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {hintTier === 0
                    ? 'Reveal Hint 1 (Concept)'
                    : hintTier < 4
                      ? `Reveal Hint ${hintTier + 1}`
                      : hintTier === 4
                        ? 'Reveal Hint 5 (Full Solution)'
                        : 'All 5 Hints Open'}
                </button>
              </div>
              {hintTier === 0 && (
                <p className="text-[11px] text-[var(--muted)]">
                  Stuck? Request Hint 1 (Concept) → Hint 2 (Next Step) → Hint 3 (Guided Reasoning) → Hint 4 (Worked Example) → Hint 5 (Full Solution). Solving with 0 hints earns Independent mastery credit.
                </p>
              )}
              {hintTier >= 1 && (
                <div className="text-[11px] text-[var(--ink-2)]">
                  <strong>Hint 1 (Conceptual Direction):</strong> {fiveHints.hint1Concept}
                </div>
              )}
              {hintTier >= 2 && (
                <div className="text-[11px] text-[var(--ink-2)]">
                  <strong>Hint 2 (Next Step):</strong> {fiveHints.hint2NextStep}
                </div>
              )}
              {hintTier >= 3 && (
                <div className="text-[11px] text-[var(--ink-2)]">
                  <strong>Hint 3 (Guided Reasoning):</strong> {fiveHints.hint3GuidedReasoning}
                </div>
              )}
              {hintTier >= 4 && (
                <div className="text-[11px] font-mono text-[var(--ink)]">
                  <strong>Hint 4 (Worked Example):</strong> {fiveHints.hint4WorkedExample}
                </div>
              )}
              {hintTier >= 5 && (
                <div className="text-[11px] text-[var(--emerald)] font-medium border-t border-[var(--line-soft)] pt-1.5">
                  <strong>Hint 5 (Full Solution &amp; Reasoning):</strong> {fiveHints.hint5FullSolution}
                </div>
              )}
            </div>

            {/* Context-Aware Learning Coach */}
            <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-[var(--ink)]">
                  <MessageSquare className="w-3.5 h-3.5 text-[var(--teal)]" />
                  Context-Aware Learning Coach
                </span>
                <span className="font-mono text-[10px] text-[var(--muted)]">
                  {`Mode: ${mode} · L${difficultyLevel}`}
                </span>
              </div>
              <form
                onSubmit={(e) => handleAskAssistant(e, false)}
                className="flex flex-wrap gap-1.5"
              >
                <input
                  type="text"
                  value={assistantQuestion}
                  onChange={(e) => setAssistantQuestion(e.target.value)}
                  placeholder="Ask about parameters, formulas, or errors..."
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-md border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                />
                <button
                  type="submit"
                  className="btn-pop px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  Guide Me
                </button>
                <button
                  type="button"
                  disabled={coachLoading || !assistantQuestion.trim()}
                  onClick={(e) => handleAskAssistant(e, true)}
                  className="btn-studio inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3 h-3 text-[var(--violet)]" />
                  {coachLoading ? 'Querying...' : 'AI Deep Coach'}
                </button>
              </form>
              {assistantReply && (
                <pre className="p-2.5 rounded bg-[var(--card-2)] border border-[var(--line-soft)] text-[11px] font-sans whitespace-pre-wrap text-[var(--ink)] leading-relaxed">
                  {assistantReply}
                </pre>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 4. Dedicated Computational Inspection Panel (Section 5.1E)         */
/* ------------------------------------------------------------------ */

interface InspectionPanelProps {
  labId: LabId;
  labTitle: string;
  architectureLayers: ArchitectureLayerSummary[];
  topologyLabel: string;
  defaultBatchSize: number;
  sourceLabel: string;
  snapshot: SimulationSnapshot | null;
}

export const InspectionPanel: React.FC<InspectionPanelProps> = ({
  labId,
  labTitle,
  architectureLayers,
  topologyLabel,
  defaultBatchSize,
  sourceLabel,
  snapshot,
}) => {
  return (
    <div className="space-y-4">
      <PerformanceMetricsDashboard
        architecture={architectureLayers}
        topologyLabel={topologyLabel}
        defaultBatchSize={defaultBatchSize}
        title={`Performance Metrics · ${labTitle}`}
        sourceLabel={sourceLabel}
        defaultShowBreakdown={true}
      />

      <div className="studio-card-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--teal)]" />
            <span className="font-display text-xs font-bold text-[var(--ink)]">
              Intermediate State &amp; Tensor Shape Inspector
            </span>
          </div>
          <span className="font-mono text-[10px] text-[var(--muted)]">
            {`Lab ID: ${labId} · Topology: ${topologyLabel}`}
          </span>
        </div>

        {snapshot ? (
          <div className="space-y-3">
            <div className="text-xs text-[var(--ink-2)]">
              <strong>Selected Component:</strong>{' '}
              <span className="font-mono text-[var(--ink)]">{snapshot.selectedComponent}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {Object.entries(snapshot.summaryMetrics).map(([k, v]) => (
                <div
                  key={k}
                  className="p-2.5 rounded-lg bg-[var(--sheet)] border border-[var(--line)] text-xs font-mono tabular-nums"
                >
                  <div className="text-[10px] font-sans text-[var(--muted)]">{k}</div>
                  <div className="font-bold text-[var(--ink)] truncate">{String(v)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--muted)]">
            Interact with any slider, weight, kernel, or breakpoint inside the Experiment Panel above to stream live tensor values and intermediate layer shapes here.
          </p>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 5. Execution, Templates & Practical Challenge Panel                */
/* ------------------------------------------------------------------ */

interface ExecutionAndChallengePanelProps {
  labId: LabId;
  evidence: LabDifficultyEvidence;
  restoredCode?: string | null;
  onUnlockImplementation: (wasAssisted: boolean) => void;
  onUnlockDebugging: (wasAssisted: boolean) => void;
  onHintUsed: (tier: number) => void;
  onReportError: (err: string | null) => void;
  onRecordRun?: (run: LabExperimentRun) => void;
}

interface WorkerCapabilities {
  executionEnvironment: string;
  pythonVersion: string;
  numpyInstalled: boolean;
  torchInstalled: boolean;
}

export const ExecutionAndChallengePanel: React.FC<ExecutionAndChallengePanelProps> = ({
  labId,
  evidence,
  restoredCode = null,
  onUnlockImplementation,
  onUnlockDebugging,
  onHintUsed,
  onReportError,
  onRecordRun,
}) => {
  const { authFetch } = useAuth();
  const profile = useMemo(() => getProgressiveLabProfile(labId), [labId]);
  const fiveHints = useMemo(
    () => normalizeFiveTierHints(profile.practicalChallenge.hints),
    [profile]
  );

  const [codeTab, setCodeTab] = useState<'numpy' | 'pytorch' | 'debug'>('numpy');
  const [code, setCode] = useState<string>(profile.practicalChallenge.starterNumpyCode);
  const [running, setRunning] = useState(false);
  const [jobStateLabel, setJobStateLabel] = useState<string>('READY');
  const [jobId, setJobId] = useState<string | null>(null);
  const [stdout, setStdout] = useState('');
  const [stderr, setStderr] = useState('');
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [evalReport, setEvalReport] = useState<PracticalEvaluationReport | null>(null);
  const [showLimitsInfo, setShowLimitsInfo] = useState(false);
  const [capabilities, setCapabilities] = useState<WorkerCapabilities | null>(null);
  const [hintTier, setHintTier] = useState(0);

  useEffect(() => {
    setCodeTab('numpy');
    setCode(profile.practicalChallenge.starterNumpyCode);
    setStdout('');
    setStderr('');
    setDurationMs(null);
    setEvalReport(null);
    setJobStateLabel('READY');
    setHintTier(0);
    onReportError(null);
  }, [labId, profile, onReportError]);

  useEffect(() => {
    if (restoredCode) {
      setCode(restoredCode);
    }
  }, [restoredCode]);

  useEffect(() => {
    if (typeof fetch === 'undefined') return;
    let active = true;
    fetch('/api/v1/executions/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setCapabilities(data as WorkerCapabilities);
      })
      .catch(() => {
        // ignore offline SSR/test
      });
    return () => {
      active = false;
    };
  }, []);

  const switchTemplate = (tab: 'numpy' | 'pytorch' | 'debug') => {
    setCodeTab(tab);
    setStdout('');
    setStderr('');
    setEvalReport(null);
    setJobStateLabel('READY');
    onReportError(null);
    if (tab === 'numpy') setCode(profile.practicalChallenge.starterNumpyCode);
    else if (tab === 'pytorch') setCode(profile.practicalChallenge.starterPytorchCode);
    else setCode(profile.practicalChallenge.buggyDebugCode);
  };

  const handleRunPython = async () => {
    if (running) return;
    setRunning(true);
    setJobStateLabel('QUEUED → RUNNING');
    setStdout('');
    setStderr('');
    setEvalReport(null);
    const nextJobId = `lab-${labId}-${Date.now().toString(36)}`;
    setJobId(nextJobId);
    const t0 = performance.now();

    try {
      const resp = await authFetch('/api/v1/executions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          datasetId: 'xor',
          clientJobId: nextJobId,
          executionType: codeTab === 'pytorch' ? 'pytorch_execution' : 'python_execution',
        }),
      });
      const data = await resp.json();
      const out = String(data.stdout ?? '');
      const err = String(data.stderr ?? data.error ?? '');
      const dur = typeof data.durationMs === 'number' ? data.durationMs : performance.now() - t0;
      setStdout(out);
      setStderr(err);
      setDurationMs(dur);
      setJobStateLabel(String(data.lifecycleState ?? (err ? 'FAILED' : 'COMPLETED')));
      onReportError(err || null);

      const report = evaluatePracticalCodeSubmission(labId, code, out, err, codeTab);
      setEvalReport(report);

      const wasAssisted = hintTier > 0;
      if (report.passedImplementation) onUnlockImplementation(wasAssisted);
      if (report.passedDebugging) onUnlockDebugging(wasAssisted);

      const translated = err ? translateExecutionError(err) : null;
      if (onRecordRun) {
        onRecordRun({
          runId: String(data.jobId ?? nextJobId),
          timestamp: new Date().toISOString(),
          executionEnvironment: 'SERVER PYTHON WORKER',
          datasetId: 'xor',
          configurationSummary: `Tab=${codeTab} · Python ${capabilities?.pythonVersion ?? '3.11'}`,
          actualResult: err
            ? translated?.headline ?? err.slice(0, 80)
            : out.split('\n').slice(-2).join(' | ') || 'Executed cleanly',
          metrics: {
            durationMs: Number(dur.toFixed(1)),
            passedChecks: report.checks.filter((c) => c.passed).length,
          },
          codeSnapshot: code,
          status: report.passedImplementation ? 'PASSED' : 'FAILED',
          errorCategory: translated?.category,
          errorSummary: err || undefined,
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unable to reach Python execution worker.';
      setStderr(msg);
      setJobStateLabel('INFRASTRUCTURE ERROR');
      onReportError(msg);
    } finally {
      setRunning(false);
    }
  };

  const handleCancelJob = async () => {
    if (!jobId) return;
    try {
      await authFetch(`/api/v1/executions/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
    } catch {
      // ignore
    }
    setJobStateLabel('CANCELLED');
    setRunning(false);
  };

  const handleDownloadTemplate = () => {
    const content = generateLabPythonTemplate(labId, codeTab === 'pytorch' ? 'pytorch' : 'numpy');
    const blob = new Blob([content], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nna_${labId}_template.py`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const translatedErr = stderr ? translateExecutionError(stderr) : null;

  return (
    <div className="space-y-4">
      {/* Preconfigured Environment & Hardware Availability Strip */}
      <div className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--teal)]">
            <Cpu className="w-3.5 h-3.5" />
            {capabilities
              ? `SERVER PYTHON ${capabilities.pythonVersion} (CPU WORKER)`
              : 'SERVER PYTHON 3.11 WORKER (CPU)'}
          </span>
          <span className="text-[var(--muted)]">
            {`State: ${jobStateLabel} · PyTorch: ${capabilities?.torchInstalled ? 'Available' : 'Export .py for GPU'} · Est. ~${profile.practicalChallenge.estimatedRuntimeMs}ms`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowLimitsInfo((v) => !v)}
          className="text-[11px] font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] underline whitespace-nowrap shrink-0"
        >
          {showLimitsInfo ? 'Hide Resource Caps' : 'Resource Caps: 6s CPU · 256MB RAM'}
        </button>
      </div>

      {showLimitsInfo && (
        <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] text-[11px] text-[var(--ink-2)] space-y-1">
          <div>
            <strong>Why these limits exist:</strong> Scripts run inside isolated ephemeral `python3 -I` subprocesses (`RLIMIT_CPU=6s`, `RLIMIT_DATA=256MB`) so bugs cannot crash the academy server. Failed runs preserve your code &amp; notebook automatically.
          </div>
          <div>
            <strong>Preconfigured environment:</strong> Standard math/statistics plus `nna_datasets.load_dataset(&apos;xor&apos;|&apos;circle&apos;|&apos;moons&apos;|&apos;spiral&apos;)` work with zero local setup.
          </div>
        </div>
      )}

      {/* Practical Challenge Spec & Template Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 studio-card-inset p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold text-[var(--violet)]">
              PRACTICAL ENGINEERING CHALLENGE
            </span>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              {evidence.implementation ? 'Level 4 Verified' : 'Level 4 Target'}
              {evidence.debugging ? ' · Level 5 Verified' : ''}
            </span>
          </div>
          <h4 className="font-display text-sm font-bold text-[var(--ink)]">
            {profile.practicalChallenge.title}
          </h4>
          <p className="text-xs text-[var(--ink-2)]">{profile.practicalChallenge.objective}</p>
          <ul className="space-y-1 text-xs text-[var(--ink-2)] list-disc list-inside">
            {profile.practicalChallenge.requirements.map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>

          {codeTab === 'debug' && (
            <div className="p-2.5 rounded bg-[var(--amber-soft)] border border-[var(--amber)] text-[11px] text-[var(--ink)]">
              <strong>Debugging Challenge (L5):</strong> Run the broken script, examine why the assertion fails, repair the implementation, and re-run to verify Level 5 Debugging!
            </div>
          )}

          {/* 5-Tier Challenge Hints */}
          <div className="pt-2 border-t border-[var(--line-soft)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--muted)]">
                Challenge Hints (5 Tiers)
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(5, hintTier + 1);
                  setHintTier(next);
                  onHintUsed(next);
                }}
                disabled={hintTier >= 5}
                className="btn-studio px-2 py-1 text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {hintTier === 0 ? 'Show Hint 1' : hintTier < 5 ? `Show Hint ${hintTier + 1}` : 'Solution Shown'}
              </button>
            </div>
            {hintTier >= 1 && (
              <p className="text-[11px] text-[var(--ink-2)]">
                <strong>1 (Concept):</strong> {fiveHints.hint1Concept}
              </p>
            )}
            {hintTier >= 2 && (
              <p className="text-[11px] text-[var(--ink-2)]">
                <strong>2 (Next Step):</strong> {fiveHints.hint2NextStep}
              </p>
            )}
            {hintTier >= 3 && (
              <p className="text-[11px] text-[var(--ink-2)]">
                <strong>3 (Guided Reasoning):</strong> {fiveHints.hint3GuidedReasoning}
              </p>
            )}
            {hintTier >= 4 && (
              <p className="text-[11px] font-mono text-[var(--ink)]">
                <strong>4 (Worked Example):</strong> {fiveHints.hint4WorkedExample}
              </p>
            )}
            {hintTier >= 5 && (
              <p className="text-[11px] text-[var(--emerald)] font-medium">
                <strong>5 (Full Solution):</strong> {fiveHints.hint5FullSolution}
              </p>
            )}
          </div>
        </div>

        {/* Code Editor & Controls */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'numpy' as const, label: 'Starter (NumPy / Python)' },
                { id: 'pytorch' as const, label: 'PyTorch Template' },
                { id: 'debug' as const, label: 'Debug Buggy Code (L5)' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTemplate(t.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    codeTab === t.id ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="btn-studio inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download .py
              </button>
              <button
                type="button"
                onClick={() => switchTemplate(codeTab)}
                className="btn-studio inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <textarea
            aria-label="Practical challenge Python editor"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={12}
            spellCheck={false}
            className="w-full p-3.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono text-xs text-[var(--ink)] leading-relaxed focus:outline-none focus:border-[var(--ink)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRunPython}
                disabled={running}
                className="btn-pop inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Executing Isolated Worker...' : 'Run & Evaluate Code'}
              </button>
              {running && (
                <button
                  type="button"
                  onClick={handleCancelJob}
                  className="btn-studio inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--amber)] whitespace-nowrap shrink-0"
                >
                  <Square className="w-3 h-3" />
                  Cancel
                </button>
              )}
            </div>
            {durationMs !== null && (
              <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                {`Completed in ${durationMs.toFixed(1)} ms`}
              </span>
            )}
          </div>

          {/* Output, Categorized Errors & Automated Correctness Evaluation */}
          {(stdout || translatedErr || evalReport) && (
            <div className="space-y-2.5">
              {evalReport && (
                <div className="studio-card-inset p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-display font-bold ${
                        evalReport.passedImplementation ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {evalReport.passedImplementation ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      {evalReport.passedImplementation
                        ? 'Correctness Verification Passed'
                        : 'Verification Failed'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-2)]">{evalReport.feedback}</p>
                  <div className="space-y-1">
                    {evalReport.checks.map((c) => (
                      <div
                        key={c.name}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <span className={c.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'}>
                          {`${c.passed ? '[PASS]' : '[FAIL]'} ${c.name}`}
                        </span>
                        <span className="text-[var(--muted)]">{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {translatedErr && (
                <div className="p-3 rounded-lg bg-[var(--amber-soft)] border border-[var(--amber)] text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-[var(--ink)]">
                      {translatedErr.headline}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-[var(--ink)]">
                      {`${translatedErr.category} · ${translatedErr.isEnvironmentFailure ? 'Execution Environment Limit' : 'Learner Implementation Issue'}`}
                    </span>
                  </div>
                  <div className="text-[var(--ink-2)]">{translatedErr.explanation}</div>
                  <div className="text-[var(--ink)] font-medium">
                    <strong>How to recover (your code is preserved):</strong> {translatedErr.remedy}
                  </div>
                </div>
              )}

              {stdout && (
                <pre className="p-3 rounded-lg bg-[var(--paper-2)] border border-[var(--line)] font-mono text-[11px] text-[var(--ink)] overflow-x-auto">
                  {stdout}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 6. Auto-Saving 13-Field Notebook, Run History & Diff Comparison    */
/* ------------------------------------------------------------------ */

interface NotebookPanelProps {
  labId: LabId;
  notebook: LabNotebookEntry;
  snapshot: SimulationSnapshot | null;
  onChangeNotebook: (next: LabNotebookEntry) => void;
  onRestoreCodeSnapshot?: (code: string) => void;
  onVerifyResearchMilestone: () => void;
  researchVerified: boolean;
}

export const NotebookPanel: React.FC<NotebookPanelProps> = ({
  labId,
  notebook,
  snapshot,
  onChangeNotebook,
  onRestoreCodeSnapshot,
  onVerifyResearchMilestone,
  researchVerified,
}) => {
  const profile = useMemo(() => getProgressiveLabProfile(labId), [labId]);
  const runs = notebook.runs ?? [];
  const [compareIdxA, setCompareIdxA] = useState(0);
  const [compareIdxB, setCompareIdxB] = useState(1);

  const updateField = <K extends keyof LabNotebookEntry>(key: K, val: LabNotebookEntry[K]) => {
    onChangeNotebook({
      ...notebook,
      [key]: val,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCaptureSnapshot = () => {
    if (!snapshot) return;
    const summaryLine = `${snapshot.selectedComponent} · ${Object.entries(snapshot.summaryMetrics)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ')}`;
    const newRun: LabExperimentRun = {
      runId: `snap-${labId}-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      executionEnvironment: 'BROWSER JS SIMULATION',
      configurationSummary: summaryLine,
      prediction: notebook.prediction || undefined,
      actualResult: summaryLine,
      metrics: snapshot.summaryMetrics,
      status: 'RECORDED',
    };
    onChangeNotebook({
      ...notebook,
      initialConfig: notebook.initialConfig || summaryLine,
      numericalResults: notebook.numericalResults
        ? `${notebook.numericalResults}\n${summaryLine}`
        : summaryLine,
      runs: [newRun, ...runs].slice(0, 20),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleExportMarkdown = () => {
    const md = [
      `# Laboratory Notebook · ${profile.labName}`,
      `Updated: ${notebook.updatedAt}`,
      '',
      `## Objective\n${notebook.objective || '—'}`,
      `## Context\n${notebook.context || '—'}`,
      `## Hypothesis\n${notebook.hypothesis || '—'}`,
      `## Configuration\n${notebook.initialConfig || '—'}`,
      `## Implementation\n${notebook.implementation || '—'}`,
      `## Prediction\n${notebook.prediction || '—'}`,
      `## Observations\n${notebook.observations || '—'}`,
      `## Numerical Results\n${notebook.numericalResults || '—'}`,
      `## Logged Parameter Changes\n${notebook.parametersChanged.length > 0 ? notebook.parametersChanged.map((p) => `- ${p}`).join('\n') : '- None logged'}`,
      `## Errors Encountered\n${notebook.errorsEncountered || '—'}`,
      `## Diagnosis\n${notebook.diagnosis || '—'}`,
      `## Corrections Attempted\n${notebook.correctionsAttempted || '—'}`,
      `## Conclusions\n${notebook.conclusions || '—'}`,
      `## Limitations\n${notebook.limitations || '—'}`,
      `## Immutable Run History (${runs.length})\n${runs.map((r) => `- [${r.timestamp}] ${r.executionEnvironment} (${r.status}): ${r.actualResult}`).join('\n') || '- No runs captured'}`,
    ].join('\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebook_${labId}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(notebook, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebook_${labId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const canVerifyResearch =
    notebook.hypothesis.trim().length >= 15 &&
    notebook.numericalResults.trim().length >= 8 &&
    notebook.conclusions.trim().length >= 15;

  const runA = runs[compareIdxA];
  const runB = runs[compareIdxB];
  const runDiffs = useMemo(
    () => (runA && runB && compareIdxA !== compareIdxB ? compareExperimentRuns(runA, runB) : []),
    [runA, runB, compareIdxA, compareIdxB]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)] text-xs">
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--muted)]">
          <Save className="w-3.5 h-3.5 text-[var(--emerald)]" />
          <span>{`Auto-saved locally · ${notebook.updatedAt.slice(11, 19)} UTC · ${runs.length} recorded runs`}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot && (
            <button
              type="button"
              onClick={handleCaptureSnapshot}
              className="btn-studio px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Record Live Snapshot Run
            </button>
          )}
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Markdown
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-studio px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Export JSON
          </button>
        </div>
      </div>

      {/* All 13 Structured Notebook Sections (Document 04 Section 10.1) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Objective</label>
          <textarea
            rows={2}
            value={notebook.objective}
            onChange={(e) => updateField('objective', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Context (Why It Matters)</label>
          <textarea
            rows={2}
            value={notebook.context ?? ''}
            onChange={(e) => updateField('context', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Hypothesis (Required for Level 7)</label>
          <textarea
            rows={2}
            placeholder="Predict what changing parameter X will cause and why..."
            value={notebook.hypothesis}
            onChange={(e) => updateField('hypothesis', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Prediction (Before Execution)</label>
          <textarea
            rows={2}
            placeholder="Record expected scalar/curve value before executing..."
            value={notebook.prediction ?? ''}
            onChange={(e) => updateField('prediction', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono text-[11px] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Configuration (Parameters &amp; Seeds)</label>
          <textarea
            rows={2}
            value={notebook.initialConfig}
            onChange={(e) => updateField('initialConfig', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono text-[11px] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Implementation Notes / Architecture</label>
          <textarea
            rows={2}
            placeholder="Record layer topology, optimizer, loss, or Python implementation notes..."
            value={notebook.implementation ?? ''}
            onChange={(e) => updateField('implementation', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono text-[11px] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Observations</label>
          <textarea
            rows={2}
            placeholder="What actually changed visually and mathematically?"
            value={notebook.observations}
            onChange={(e) => updateField('observations', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Numerical Results</label>
          <textarea
            rows={2}
            placeholder="Record measured loss, accuracy, latency, or gradient error..."
            value={notebook.numericalResults}
            onChange={(e) => updateField('numericalResults', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono text-[11px] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Errors Encountered</label>
          <textarea
            rows={2}
            placeholder="Failures, divergences, or sandbox assertions observed..."
            value={notebook.errorsEncountered}
            onChange={(e) => updateField('errorsEncountered', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Diagnosis &amp; Suspected Causes</label>
          <textarea
            rows={2}
            placeholder="Why did the failure occur internally (e.g., saturated sigmoid, omitted x factor)?"
            value={notebook.diagnosis ?? ''}
            onChange={(e) => updateField('diagnosis', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Corrections Attempted</label>
          <textarea
            rows={2}
            placeholder="Code or hyperparameter changes made to isolate and fix the root cause..."
            value={notebook.correctionsAttempted}
            onChange={(e) => updateField('correctionsAttempted', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Limitations (What Is Not Established)</label>
          <textarea
            rows={2}
            placeholder="Scope limits (small synthetic sample size, single seed, CPU-only run)..."
            value={notebook.limitations ?? ''}
            onChange={(e) => updateField('limitations', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="font-semibold text-[var(--ink-2)]">Conclusions (Required for Level 7)</label>
          <textarea
            rows={2}
            placeholder="Summarize evidence supporting or refuting your hypothesis..."
            value={notebook.conclusions}
            onChange={(e) => updateField('conclusions', e.target.value)}
            className="w-full p-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
        </div>
      </div>

      {/* Immutable Run History + Run-to-Run Side-by-Side Comparison (FR-036, FR-039) */}
      {runs.length > 0 && (
        <div className="studio-card-inset p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-[var(--ink)]">
              <GitCompare className="w-3.5 h-3.5 text-[var(--teal)]" />
              Immutable Experiment Run Records ({runs.length})
            </span>
            {runs.length >= 2 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <select
                  aria-label="Select Run A to compare"
                  value={compareIdxA}
                  onChange={(e) => setCompareIdxA(Number(e.target.value))}
                  className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  {runs.map((r, i) => (
                    <option key={r.runId} value={i}>{`Run #${runs.length - i} (${r.status})`}</option>
                  ))}
                </select>
                <span>vs</span>
                <select
                  aria-label="Select Run B to compare"
                  value={compareIdxB}
                  onChange={(e) => setCompareIdxB(Number(e.target.value))}
                  className="px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  {runs.map((r, i) => (
                    <option key={r.runId} value={i}>{`Run #${runs.length - i} (${r.status})`}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px] font-mono">
            {runs.slice(0, 6).map((r, idx) => (
              <div
                key={r.runId}
                className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-[var(--ink)]">{`Run #${runs.length - idx}`}</span>
                  <span className="text-[var(--muted)]">{` · ${r.executionEnvironment} · ${r.status}`}</span>
                  <div className="text-[var(--ink-2)] truncate">{r.actualResult}</div>
                </div>
                {r.codeSnapshot && onRestoreCodeSnapshot && (
                  <button
                    type="button"
                    onClick={() => onRestoreCodeSnapshot(r.codeSnapshot!)}
                    className="btn-studio px-2 py-1 text-[10px] font-sans font-semibold whitespace-nowrap shrink-0"
                  >
                    Restore Code Snapshot
                  </button>
                )}
              </div>
            ))}
          </div>

          {runDiffs.length > 0 && (
            <div className="overflow-x-auto border-t border-[var(--line-soft)] pt-2">
              <table className="w-full text-[11px] font-mono text-left">
                <thead>
                  <tr className="text-[var(--muted)] border-b border-[var(--line)]">
                    <th className="py-1 pr-3">Comparison Field</th>
                    <th className="py-1 pr-3">Run A</th>
                    <th className="py-1 pr-3">Run B</th>
                    <th className="py-1">Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {runDiffs.map((row) => (
                    <tr key={row.field} className="border-b border-[var(--line-soft)]">
                      <td className="py-1 pr-3 font-sans font-semibold text-[var(--ink)]">{row.field}</td>
                      <td className="py-1 pr-3 text-[var(--ink-2)]">{row.runAValue}</td>
                      <td className="py-1 pr-3 text-[var(--ink-2)]">{row.runBValue}</td>
                      <td className={`py-1 ${row.changed ? 'text-[var(--teal)] font-bold' : 'text-[var(--muted)]'}`}>
                        {row.delta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {notebook.parametersChanged.length > 0 && (
        <div className="studio-card-inset p-3 space-y-1 text-[11px] font-mono">
          <div className="font-sans font-semibold text-[var(--muted)]">
            Logged Parameter Changes ({notebook.parametersChanged.length})
          </div>
          {notebook.parametersChanged.slice(-4).map((entry, idx) => (
            <div key={idx} className="text-[var(--ink-2)] truncate">
              {entry}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-[11px] text-[var(--muted)]">
          Provide Hypothesis, Numerical Results, and Conclusions to earn Level 7 Research competence.
        </span>
        <button
          type="button"
          onClick={onVerifyResearchMilestone}
          disabled={!canVerifyResearch || researchVerified}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 ${
            researchVerified
              ? 'btn-studio text-[var(--emerald)] font-semibold'
              : 'btn-pop disabled:opacity-45'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {researchVerified ? 'Level 7 Research Verified' : 'Record Research Conclusion (Unlock Level 7)'}
        </button>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 7. Assessment, 7-Level Progression & Independent vs Assisted Track */
/* ------------------------------------------------------------------ */

interface AssessmentAndProgressionPanelProps {
  labId: LabId;
  progress: AcademyProgressState;
  labProgression: LabProgressionMap;
  evidence: LabDifficultyEvidence;
  onSelectMode: (m: LabLearningMode) => void;
  onSelectLab: (lab: LabId) => void;
  onSelectLesson?: (lessonId: string) => void;
}

export const AssessmentAndProgressionPanel: React.FC<AssessmentAndProgressionPanelProps> = ({
  labId,
  progress,
  labProgression,
  evidence,
  onSelectMode,
  onSelectLab,
  onSelectLesson,
}) => {
  const recommendations: AdaptiveRecommendation[] = useMemo(
    () => computeAdaptiveRecommendations(labId, progress, labProgression),
    [labId, progress, labProgression]
  );
  const assistance = getAssistanceStats(evidence);

  return (
    <section
      aria-label="Assessment and Competence Progression"
      className="studio-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
        <div>
          <h2 className="font-display text-sm font-bold text-[var(--ink)]">
            Assessment, 7-Level Competence Progression &amp; Adaptive Next Steps
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Levels unlock through demonstrated capability (concepts, parameter experiments, code checks, debugging, optimization, and research), distinguishing independent vs. assisted wins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
          <span>{`Independent Wins: ${assistance.independentSuccesses}`}</span>
          <span>·</span>
          <span>{`Assisted Wins: ${assistance.assistedSuccesses}`}</span>
          <span>·</span>
          <span>{`Hints Used: ${assistance.hintsUsed}`}</span>
        </div>
      </div>

      {/* 7-Level Difficulty Ladder */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
        {DIFFICULTY_LEVELS.map((lvl) => {
          const done = evidence[lvl.key];
          return (
            <div
              key={lvl.level}
              title={lvl.unlockRequirement}
              className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                done
                  ? 'border-[var(--emerald)] bg-[var(--emerald-soft)]/50'
                  : 'border-[var(--line)] bg-[var(--sheet)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                <span className="font-bold text-[var(--ink)]">{`L${lvl.level}`}</span>
                <span className={done ? 'text-[var(--emerald)] font-bold' : 'text-[var(--muted)]'}>
                  {done ? 'VERIFIED' : lvl.expectedAbility}
                </span>
              </div>
              <div className="font-display font-bold text-[var(--ink)] truncate">
                {lvl.name}
              </div>
              <div className="text-[10px] text-[var(--muted)] leading-snug">
                {lvl.activity}
              </div>
            </div>
          );
        })}
      </div>

      {/* Adaptive Recommendations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        {recommendations.map((rec) => (
          <div
            key={rec.title}
            className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="text-xs font-display font-bold text-[var(--ink)]">
                {rec.title}
              </div>
              <p className="text-[11px] text-[var(--muted)]">{rec.reason}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (rec.targetLessonId && onSelectLesson) {
                  onSelectLesson(rec.targetLessonId);
                } else if (rec.targetMode) {
                  onSelectMode(rec.targetMode);
                } else if (rec.targetLabId) {
                  onSelectLab(rec.targetLabId);
                }
              }}
              className="btn-studio inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {rec.actionLabel}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
