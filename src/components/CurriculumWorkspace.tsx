import React, { useState, useEffect } from 'react';
import { CURRICULUM_LEVELS, getLessonById } from '../data/curriculum';
import {
  AcademyProgressState,
  LessonProgress,
  LessonReflectionEntry,
  ResearchDossierEntry,
  SimulationSnapshot,
} from '../types/academy';
import { getLessonAuthoringMetadata } from '../engine/curriculumGovernance';
import { CurriculumSidebar } from './CurriculumSidebar';
import { LabRouter } from './labs/LabRouter';
import {
  ConclusionDefenseEvaluation,
  evaluateConclusionDefense,
} from '../engine/advancedEngineering';
import {
  PYTHON_ENGINEERING_PROJECTS,
  ProjectId,
  ProjectRunReport,
  runProjectSuite,
} from '../engine/pythonProjects';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Code2,
  FlaskConical,
  Award,
  Microscope,
  Copy,
  Check,
  Play,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  MessageSquare,
  ClipboardCheck,
} from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspaceStore';
import { ExecutionEnvironmentBadge } from './ui/DesignSystem';
import { QuickKnowledgeCheckModal } from './QuickKnowledgeCheckModal';

interface CurriculumWorkspaceProps {
  activeLessonId: string;
  onSelectLesson: (lessonId: string) => void;
  progress: AcademyProgressState;
  onMarkViewed: (lessonId: string) => void;
  onMarkLessonCompleted?: (lessonId: string, completed: boolean) => void;
  onMarkPracticalPassed: (lessonId: string) => void;
  onValidationCheck?: (checkType: string) => void;
  onSubmitQuizScore: (lessonId: string, scorePct: number) => void;
  simulationSnapshot: SimulationSnapshot | null;
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onResearchReport: () => void;
  onSaveDossierEntry?: (entry: ResearchDossierEntry) => void;
  savedDossier?: ResearchDossierEntry[];
  onOpenTutor?: () => void;
}

type LessonTab = 'concept' | 'simulation' | 'code' | 'mastery' | 'research';

function mapLessonToProjectId(levelNumber: number, labId: string): ProjectId {
  if (labId === 'transformer-lab') return 'causal-attention';
  if (labId === 'cnn-lab' || labId === 'rnn-lab') return 'cnn-edge-pipeline';
  if (labId === 'systems-mlops' || labId === 'research-lab' || levelNumber >= 13) {
    return 'quantized-serving';
  }
  if (
    labId === 'backprop' ||
    labId === 'loss-lab' ||
    labId === 'optimizers' ||
    labId === 'training-failure' ||
    (levelNumber >= 6 && levelNumber <= 10)
  ) {
    return 'backprop-gradcheck';
  }
  return 'xor-mlp';
}

export const CurriculumWorkspace: React.FC<CurriculumWorkspaceProps> = ({
  activeLessonId,
  onSelectLesson,
  progress,
  onMarkViewed,
  onMarkLessonCompleted,
  onMarkPracticalPassed,
  onValidationCheck,
  onSubmitQuizScore,
  simulationSnapshot,
  onSnapshotChange,
  onResearchReport,
  onSaveDossierEntry,
  savedDossier = [],
  onOpenTutor,
}) => {
  const lesson = getLessonById(activeLessonId) ?? CURRICULUM_LEVELS[0].lessons[0];
  const leftCollapsed = useWorkspaceStore((s) => s.leftPanelCollapsed);
  const rightCollapsed = useWorkspaceStore((s) => s.rightPanelCollapsed);
  const toggleLeftPanel = useWorkspaceStore((s) => s.toggleLeftPanel);
  const toggleRightPanel = useWorkspaceStore((s) => s.toggleRightPanel);
  const resetPanelLayout = useWorkspaceStore((s) => s.resetPanelLayout);

  const [activeTab, setActiveTab] = useState<LessonTab>('concept');
  const [quickCheckOpen, setQuickCheckOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<'numpy' | 'pytorch' | null>(null);
  const [projectReport, setProjectReport] = useState<ProjectRunReport | null>(null);
  const [inquiryHypothesis, setInquiryHypothesis] = useState('');
  const [inquiryConclusion, setInquiryConclusion] = useState('');
  const [inquiryEval, setInquiryEval] = useState<ConclusionDefenseEvaluation | null>(null);
  const [reflection, setReflection] = useState<LessonReflectionEntry>({
    lessonId: lesson.id,
    understandingShift: '',
    keyAssumptions: '',
    failureObserved: '',
    supportingEvidence: '',
    remainingUncertainty: '',
    updatedAt: '',
  });
  const [reflectionSavedAt, setReflectionSavedAt] = useState<string | null>(null);

  const authoringMeta = getLessonAuthoringMetadata(lesson.id);

  const centerColSpanClass =
    leftCollapsed && rightCollapsed
      ? 'lg:col-span-12'
      : leftCollapsed || rightCollapsed
        ? 'lg:col-span-9'
        : 'lg:col-span-6';

  const matchedProjectId = mapLessonToProjectId(lesson.levelNumber, lesson.labId);
  const matchedProject =
    PYTHON_ENGINEERING_PROJECTS.find((p) => p.id === matchedProjectId) ??
    PYTHON_ENGINEERING_PROJECTS[0];

  useEffect(() => {
    onMarkViewed(lesson.id);
    setQuickCheckOpen(false);
    setAnswers({});
    setQuizFeedback(null);
    setCopiedCode(null);
    setProjectReport(null);
    setInquiryHypothesis(
      `Investigating ${lesson.title}: changing control parameters will produce measurable, mechanism-consistent shifts in ${lesson.labId} outputs.`
    );
    setInquiryConclusion('');
    setInquiryEval(null);
    let restored: LessonReflectionEntry | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('nnea_lesson_reflections_v1');
        if (raw) {
          const map = JSON.parse(raw) as Record<string, LessonReflectionEntry>;
          if (map && map[lesson.id]) restored = map[lesson.id];
        }
      } catch {
        // Ignore storage read failure
      }
    }
    setReflection(
      restored ?? {
        lessonId: lesson.id,
        understandingShift: '',
        keyAssumptions: '',
        failureObserved: '',
        supportingEvidence: '',
        remainingUncertainty: '',
        updatedAt: '',
      }
    );
    setReflectionSavedAt(restored?.updatedAt || null);
  }, [lesson.id, lesson.title, lesson.labId, onMarkViewed]);

  const handleSaveReflection = () => {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const nextEntry: LessonReflectionEntry = {
      ...reflection,
      lessonId: lesson.id,
      updatedAt: stamp,
    };
    setReflection(nextEntry);
    setReflectionSavedAt(stamp);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('nnea_lesson_reflections_v1');
        const map = raw ? (JSON.parse(raw) as Record<string, LessonReflectionEntry>) : {};
        map[lesson.id] = nextEntry;
        window.localStorage.setItem('nnea_lesson_reflections_v1', JSON.stringify(map));
      } catch {
        // Ignore storage write failure
      }
    }
  };

  const handleCopyCode = (side: 'numpy' | 'pytorch', code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(side);
    window.setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleRunMatchedProject = () => {
    const report = runProjectSuite(matchedProject.id);
    setProjectReport(report);
    if (report.passedAll && lesson.labId === 'python-lab') {
      handleValidation('exploration-complete');
    }
  };

  const lessonProg: LessonProgress = progress.lessons[lesson.id] ?? {
    viewed: true,
    completed: false,
    quickCheckPassed: false,
    practicalPassed: false,
    quizScore: null,
    mastered: false,
  };
  const isLessonCompleted = Boolean(lessonProg.completed);

  const handleValidation = (checkType: string) => {
    onValidationCheck?.(checkType);
    if (
      checkType === lesson.practicalExercise.checkType ||
      lesson.practicalExercise.checkType === 'exploration-complete'
    ) {
      onMarkPracticalPassed(lesson.id);
    }
  };

  const handleGradeQuiz = () => {
    const total = lesson.quiz.length;
    if (total === 0) return;
    let correct = 0;
    for (const q of lesson.quiz) {
      if (answers[q.id] === q.correctIndex) correct++;
    }
    const pct = Math.round((correct / total) * 100);
    onSubmitQuizScore(lesson.id, pct);
    setQuizFeedback(
      pct >= 80
        ? `Passed (${pct}%). ${lessonProg.practicalPassed ? 'Lesson Mastery Earned!' : 'Now complete the Practical Simulation Validation to unlock Mastery.'}`
        : `Scored ${pct}%. Review the explanations below and aim for ≥ 80% to earn mastery.`
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
      {/* Compact mobile/tablet lesson picker */}
      <div className="lg:hidden mb-4 studio-card p-3">
        <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
          Active Module &amp; Lesson (Levels 0–15)
        </label>
        <select
          value={lesson.id}
          onChange={(e) => onSelectLesson(e.target.value)}
          className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
        >
          {CURRICULUM_LEVELS.map((lvl) => (
            <optgroup key={lvl.id} label={lvl.title}>
              {lvl.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} {progress.lessons[l.id]?.mastered ? '✓' : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Three-Panel Workspace Layout Toolbar (Document 12 §9.1) */}
      <div className="hidden lg:flex items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLeftPanel}
            aria-expanded={!leftCollapsed}
            className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
          >
            {leftCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            {leftCollapsed ? 'Show Course Tree' : 'Hide Course Tree'}
          </button>
          <button
            type="button"
            onClick={toggleRightPanel}
            aria-expanded={!rightCollapsed}
            className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
          >
            {rightCollapsed ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
            {rightCollapsed ? 'Show Inspector' : 'Hide Inspector'}
          </button>
          {(leftCollapsed || rightCollapsed) && (
            <button
              type="button"
              onClick={resetPanelLayout}
              className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Layout
            </button>
          )}
        </div>
        <span className="text-[11px] font-mono text-[var(--muted)]">
          Three-Panel Learning Workspace · Level {lesson.levelNumber}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Collapsible Color-Coded Course Tree */}
        {!leftCollapsed && (
          <div className="hidden lg:block lg:col-span-3 lg:sticky lg:top-[4.5rem]">
            <CurriculumSidebar
              activeLessonId={lesson.id}
              onSelectLesson={onSelectLesson}
              progress={progress}
            />
          </div>
        )}

        {/* CENTER PANEL: Lesson Content & Interactive Stage */}
        <main className={`${centerColSpanClass} space-y-4 min-w-0`}>
          <div className="studio-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span>
                Level {lesson.levelNumber} · {lesson.estimatedMinutes} min ·{' '}
                <span className="font-mono tabular-nums">
                  {`v${authoringMeta.version} · ${authoringMeta.reviewStatus} · ${authoringMeta.difficultyTier}`}
                </span>{' '}
                ·{' '}
                <span className={lessonProg.mastered ? 'text-[var(--emerald)] font-semibold' : ''}>
                  {lessonProg.mastered ? 'Mastered' : 'In Progress'}
                </span>
              </span>
              <span className="font-mono tabular-nums">
                Practical: {lessonProg.practicalPassed ? 'Verified' : 'Pending'} · Quiz:{' '}
                {lessonProg.quizScore !== null ? `${lessonProg.quizScore}%` : '—'}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-display font-extrabold tracking-tight text-[var(--ink)]">
                {lesson.title}
              </h1>
              <p className="text-sm text-[var(--ink-2)] mt-1">{lesson.subtitle}</p>
              <div className="mt-2.5 text-[11px] font-mono text-[var(--muted)] flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  Required for Assessment:{' '}
                  <strong className="text-[var(--ink-2)]">
                    {authoringMeta.requiredPrerequisites.length > 0
                      ? authoringMeta.requiredPrerequisites.join(', ')
                      : 'None (Entry Accessible)'}
                  </strong>
                </span>
                {authoringMeta.recommendedPrerequisites.length > 0 && (
                  <span>
                    Recommended Context (Non-blocking):{' '}
                    <strong className="text-[var(--ink-2)]">
                      {authoringMeta.recommendedPrerequisites.join(', ')}
                    </strong>
                  </span>
                )}
                <span>
                  Competencies:{' '}
                  <strong className="text-[var(--ink-2)]">
                    {authoringMeta.competencyTargets.join(', ')}
                  </strong>
                </span>
              </div>
            </div>

            {/* Lesson Completion Gate via Quick Knowledge Check */}
            <div className="studio-card-inset px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {isLessonCompleted ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[var(--emerald)] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-[var(--emerald)]">
                      Lesson Completed
                    </span>
                    <span className="text-[var(--muted)] truncate">
                      · Quick Knowledge Check verified
                    </span>
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
                    <span className="text-[var(--ink-2)]">
                      Pass a short Quick Knowledge Check to mark this lesson completed.
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isLessonCompleted ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setQuickCheckOpen(true)}
                      className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-[var(--teal)]" />
                      Review Quick Check
                    </button>
                    {onMarkLessonCompleted && (
                      <button
                        type="button"
                        onClick={() => onMarkLessonCompleted(lesson.id, false)}
                        className="btn-studio px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
                      >
                        Unmark
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setQuickCheckOpen(true)}
                    className="btn-pop inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Mark Lesson as Completed
                  </button>
                )}
              </div>
            </div>

            {/* 4-Stage Lesson Navigation Tabs */}
            <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--line)]">
              {[
                { id: 'concept' as const, label: '01. Concept & Context', icon: BookOpen },
                { id: 'simulation' as const, label: '02. Math & Live Lab', icon: FlaskConical },
                { id: 'code' as const, label: '03. Python & Failures', icon: Code2 },
                { id: 'mastery' as const, label: '04. Mastery Check', icon: Award },
                { id: 'research' as const, label: '05. Research Inquiry', icon: Microscope },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'btn-pop'
                        : 'btn-studio text-[var(--ink-2)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeTab === 'concept' && (
            <div className="studio-card p-6 space-y-5 text-sm leading-relaxed">
              <div className="studio-card-inset p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-display font-bold uppercase tracking-wider text-[var(--teal)]">
                    Measurable Learning Objectives &amp; Evidence Traceability
                  </h2>
                  <span className="text-[11px] font-mono text-[var(--muted)]">
                    {authoringMeta.learningObjectives.length} observable targets
                  </span>
                </div>
                <ul className="space-y-2 text-xs">
                  {authoringMeta.learningObjectives.map((obj) => (
                    <li key={obj.id} className="space-y-0.5">
                      <div className="text-[var(--ink)] font-medium">
                        <span className="font-mono uppercase text-[11px] text-[var(--accent)] mr-2">
                          [{obj.category}]
                        </span>
                        {obj.action}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--muted)]">
                        Evidence: {obj.evidenceTarget} · Domain: {obj.competencyDomain}
                      </div>
                    </li>
                  ))}
                </ul>
                {authoringMeta.crossDomainDependencies.length > 0 && (
                  <div className="pt-2 border-t border-[var(--line)] text-[11px] font-mono text-[var(--muted)]">
                    Cross-Domain Bridge: {authoringMeta.crossDomainDependencies.join(' | ')}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <h2 className="text-xs font-display font-bold uppercase tracking-wider text-[var(--accent)]">
                  1. Real-World Problem
                </h2>
                <p className="text-[var(--ink-2)]">{lesson.realWorldProblem}</p>
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xs font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                  2. Background Context &amp; Why It Exists
                </h2>
                <p className="text-[var(--ink-2)]">{lesson.backgroundContext} {lesson.whyItExists}</p>
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xs font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                  3. Fundamental Concept &amp; Internal Mechanism
                </h2>
                <p className="text-[var(--ink-2)]">{lesson.fundamentalConcept}</p>
                <p className="text-[var(--muted)] pt-1">{lesson.internalMechanism}</p>
              </div>
              <div className="studio-card-inset p-4 space-y-1.5">
                <div className="text-xs font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                  Engineering Application
                </div>
                <p className="text-xs text-[var(--ink-2)]">{lesson.engineeringApplication}</p>
              </div>
              <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[var(--muted)]">
                  {isLessonCompleted
                    ? 'Quick Knowledge Check completed for this lesson.'
                    : 'Ready to verify understanding of this lesson before moving on?'}
                </span>
                <button
                  type="button"
                  onClick={() => setQuickCheckOpen(true)}
                  className={`${isLessonCompleted ? 'btn-studio' : 'btn-pop'} inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0`}
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  {isLessonCompleted ? 'Review Quick Knowledge Check' : 'Quick Check & Complete Lesson'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'simulation' && (
            <div className="space-y-4">
              <div className="studio-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Core Mathematical Formulation
                  </div>
                  <ExecutionEnvironmentBadge
                    kind="browser_simulation"
                    detail="Synchronized TS Computation"
                  />
                </div>
                <div>
                  <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line-strong)] font-mono text-sm text-[var(--ink)]">
                    {lesson.equation}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--muted)]">
                    Worked Numerical Example · {lesson.workedExample.title}
                  </div>
                  <div className="text-xs font-mono text-[var(--ink-2)]">
                    Inputs: {lesson.workedExample.inputs}
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-xs text-[var(--ink-2)]">
                    {lesson.workedExample.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                  <div className="text-xs font-mono font-semibold text-[var(--emerald)]">
                    Result: {lesson.workedExample.output}
                  </div>
                  <p className="text-xs text-[var(--muted)]">{lesson.workedExample.interpretation}</p>
                </div>
              </div>

              <div className="text-xs text-[var(--ink-2)] px-1">
                {lesson.labPrompt}
              </div>

              <LabRouter
                labId={lesson.labId}
                onSnapshotChange={onSnapshotChange}
                onValidationPass={handleValidation}
                onResearchReport={onResearchReport}
                onSaveDossierEntry={onSaveDossierEntry}
                savedDossier={savedDossier}
              />
            </div>
          )}

          {activeTab === 'code' && (
            <div className="space-y-4">
              <div className="studio-card p-5 space-y-4">
                <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                  Python Implementation: From-Scratch vs PyTorch
                </h2>
                <div className="space-y-3">
                  <div className="studio-card-inset overflow-hidden">
                    <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        From-Scratch (NumPy)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode('numpy', lesson.pythonScratchCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
                      >
                        {copiedCode === 'numpy' ? (
                          <Check className="w-3 h-3 text-[var(--emerald)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedCode === 'numpy' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="p-3.5 bg-[var(--sheet)] font-mono text-xs overflow-x-auto leading-relaxed text-[var(--ink)]">
                      {lesson.pythonScratchCode}
                    </pre>
                  </div>
                  <div className="studio-card-inset overflow-hidden">
                    <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        PyTorch Framework Equivalent
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode('pytorch', lesson.pythonFrameworkCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
                      >
                        {copiedCode === 'pytorch' ? (
                          <Check className="w-3 h-3 text-[var(--emerald)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedCode === 'pytorch' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="p-3.5 bg-[var(--sheet)] font-mono text-xs overflow-x-auto leading-relaxed text-[var(--ink)]">
                      {lesson.pythonFrameworkCode}
                    </pre>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {lesson.frameworkComparisonNote}
                  </p>
                </div>
              </div>

              <div className="studio-card p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono font-semibold text-[var(--accent)]">
                      Practical Engineering Deliverable · {matchedProject.levelTag}
                    </div>
                    <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                      {matchedProject.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunMatchedProject}
                    className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run Matching Project Benchmark
                  </button>
                </div>

                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  {matchedProject.objective}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="studio-card-inset p-3 space-y-1.5">
                    <div className="font-display font-bold text-[var(--ink)]">
                      Deliverable Checklist
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-[var(--ink-2)]">
                      {matchedProject.deliverableChecklist.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="studio-card-inset p-3 space-y-1.5">
                    <div className="font-display font-bold text-[var(--amber)]">
                      Engineering Trap to Avoid
                    </div>
                    <p className="text-[var(--ink-2)] leading-relaxed">
                      {matchedProject.engineeringTrap}
                    </p>
                  </div>
                </div>

                {projectReport && (
                  <div className="space-y-2 pt-2 border-t border-[var(--line)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-display font-bold ${
                          projectReport.passedAll ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                        }`}
                      >
                        {projectReport.passedAll ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" />
                        )}
                        {projectReport.summary}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--muted)]">
                        {projectReport.durationMs.toFixed(1)} ms
                      </span>
                    </div>
                    {projectReport.assertions.map((a) => (
                      <div
                        key={a.name}
                        className="studio-card-inset flex flex-wrap items-center justify-between gap-2 p-2.5 text-xs"
                      >
                        <span
                          className={`inline-flex items-center gap-2 font-semibold ${
                            a.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                          }`}
                        >
                          {a.passed ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                          )}
                          {a.name}
                        </span>
                        <span className="font-mono tabular-nums text-[var(--muted)]">
                          Target: {a.expected} · Measured:{' '}
                          <strong className="text-[var(--ink)]">{a.measured}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="studio-card p-5 space-y-4">
                <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                  Common Mistakes &amp; Failure Analysis
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-xs text-[var(--ink-2)]">
                  {lesson.commonMistakes.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
                <div className="space-y-3 pt-2 border-t border-[var(--line)]">
                  {lesson.failureAnalysis.map((fa, i) => (
                    <div key={i} className="studio-card-inset p-3 text-xs space-y-1">
                      <div className="font-semibold text-[var(--amber)]">{fa.mode}</div>
                      <div><strong>Cause:</strong> {fa.cause}</div>
                      <div><strong>Symptom:</strong> {fa.symptom}</div>
                      <div><strong>Remedy:</strong> {fa.remedy}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'mastery' && (
            <div className="space-y-4">
              {/* Practical Exercise Verification */}
              <div className="studio-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                    Practical Exercise · {lesson.practicalExercise.title}
                  </h2>
                  {lessonProg.practicalPassed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--emerald)]">
                      <CheckCircle2 className="w-4 h-4" /> Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--amber)]">
                      <AlertCircle className="w-4 h-4" /> Pending in Lab
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  {lesson.practicalExercise.instruction}
                </p>
                {!lessonProg.practicalPassed && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('simulation')}
                    className="btn-pop px-3 py-1.5 text-xs"
                  >
                    Go to Live Lab
                  </button>
                )}
              </div>

              {/* Knowledge Assessment */}
              <div className="studio-card p-5 space-y-4">
                <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                  Knowledge Assessment (≥ 80% Required for Mastery)
                </h2>
                {lesson.quiz.map((q, qIdx) => (
                  <div key={q.id} className="space-y-2 pt-2 border-t border-[var(--line)]">
                    <div className="text-xs font-semibold text-[var(--ink)]">
                      {qIdx + 1}. {q.prompt}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => {
                        const chosen = answers[q.id] === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                            className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                              chosen
                                ? 'btn-pop font-semibold'
                                : 'studio-card-inset text-[var(--ink-2)] hover:border-[var(--ink)]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {lessonProg.quizScore !== null && (
                      <div className="text-xs text-[var(--muted)]">
                        Explanation: {q.explanation}
                      </div>
                    )}
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleGradeQuiz}
                    className="btn-pop px-4 py-2 text-xs"
                  >
                    Submit Assessment
                  </button>
                  {quizFeedback && (
                    <span className="text-xs font-medium text-[var(--ink-2)]">
                      {quizFeedback}
                    </span>
                  )}
                </div>
              </div>

              {/* Engineering Challenge & Summary */}
              <div className="studio-card p-5 space-y-3 text-xs">
                <div>
                  <div className="font-display font-bold text-[var(--ink)]">Engineering Challenge</div>
                  <p className="text-[var(--ink-2)] mt-1">{lesson.engineeringChallengeSummary}</p>
                </div>
                <div className="pt-2 border-t border-[var(--line)]">
                  <div className="font-display font-bold text-[var(--ink)]">Lesson Summary</div>
                  <ul className="list-disc list-inside space-y-1 text-[var(--ink-2)] mt-1">
                    {lesson.summaryPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Section 13: Structured Engineering Reflection (Document 13 §8.14) */}
              <div className="studio-card p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                      Structured Engineering Reflection
                    </h2>
                    <p className="text-[var(--muted)] mt-0.5">
                      Document what shifted in your understanding, critical assumptions, observed failures, quantitative evidence, and open uncertainties.
                    </p>
                  </div>
                  {reflectionSavedAt && (
                    <span className="font-mono text-[11px] text-[var(--emerald)]">
                      Saved {reflectionSavedAt}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[var(--ink-2)] mb-1">
                      1. {authoringMeta.reflectionPrompts[0]}
                    </label>
                    <textarea
                      rows={2}
                      value={reflection.understandingShift}
                      onChange={(e) =>
                        setReflection((prev) => ({ ...prev, understandingShift: e.target.value }))
                      }
                      placeholder="Describe how your mental model updated..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--ink-2)] mb-1">
                      2. {authoringMeta.reflectionPrompts[1]}
                    </label>
                    <textarea
                      rows={2}
                      value={reflection.keyAssumptions}
                      onChange={(e) =>
                        setReflection((prev) => ({ ...prev, keyAssumptions: e.target.value }))
                      }
                      placeholder="List linearity, independence, scaling, or split assumptions..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--ink-2)] mb-1">
                      3. {authoringMeta.reflectionPrompts[2]}
                    </label>
                    <textarea
                      rows={2}
                      value={reflection.failureObserved}
                      onChange={(e) =>
                        setReflection((prev) => ({ ...prev, failureObserved: e.target.value }))
                      }
                      placeholder="Record failure symptoms and internal tensor/gradient clues..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--ink-2)] mb-1">
                      4. {authoringMeta.reflectionPrompts[3]}
                    </label>
                    <textarea
                      rows={2}
                      value={reflection.supportingEvidence}
                      onChange={(e) =>
                        setReflection((prev) => ({ ...prev, supportingEvidence: e.target.value }))
                      }
                      placeholder="Cite observed loss, gradient norm, accuracy, or latency..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--ink-2)] mb-1">
                    5. {authoringMeta.reflectionPrompts[4]}
                  </label>
                  <input
                    type="text"
                    value={reflection.remainingUncertainty}
                    onChange={(e) =>
                      setReflection((prev) => ({ ...prev, remainingUncertainty: e.target.value }))
                    }
                    placeholder="Identify remaining edge cases or hypotheses to test next..."
                    className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveReflection}
                    className="btn-studio px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Save Engineering Reflection
                  </button>
                </div>
              </div>
            </div>
          )}
          {activeTab === 'research' && (
            <div className="space-y-4">
              <div className="studio-card p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-display font-bold text-[var(--ink)]">
                      Controlled Module Research Inquiry · {lesson.title}
                    </h2>
                    <p className="text-[var(--muted)] mt-0.5">
                      Formulate a falsifiable hypothesis, inspect live metrics from Tab 02, and defend your conclusion quantitatively.
                    </p>
                  </div>
                  {inquiryEval && (
                    <span
                      className={`font-mono font-bold ${
                        inquiryEval.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      Rigor {inquiryEval.score}% {inquiryEval.passed ? '· Published' : '· Revise'}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-[var(--ink-2)] mb-1">
                    1. Module Hypothesis
                  </label>
                  <textarea
                    rows={2}
                    value={inquiryHypothesis}
                    onChange={(e) => setInquiryHypothesis(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>

                <div className="studio-card-inset p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[var(--ink)]">
                      2. Captured Simulation Evidence ({simulationSnapshot?.title ?? lesson.labId})
                    </span>
                    {!simulationSnapshot && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('simulation')}
                        className="text-[var(--teal)] font-semibold hover:underline"
                      >
                        Run Live Lab →
                      </button>
                    )}
                  </div>
                  {simulationSnapshot ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums pt-1">
                      {Object.entries(simulationSnapshot.summaryMetrics).map(([k, v]) => (
                        <div key={k} className="p-2 rounded bg-[var(--paper)] border border-[var(--line)]">
                          <div className="text-[10px] text-[var(--muted)]">{k}</div>
                          <div className="font-bold text-[var(--ink)] truncate">{String(v)}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[var(--muted)]">
                      Open Tab 02 (Math &amp; Live Lab) and manipulate parameters to record live computational measurements.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-[var(--ink-2)] mb-1">
                    3. Evidence-Based Conclusion Defense
                  </label>
                  <textarea
                    rows={3}
                    value={inquiryConclusion}
                    onChange={(e) => setInquiryConclusion(e.target.value)}
                    placeholder="Cite specific measured numbers from your simulation and explain the mathematical mechanism (gradient flow, parameter parity, loss reduction) that supports or refutes your hypothesis..."
                    className="w-full px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--muted)]">
                    Requires ≥ 65% rubric score (quantitative citation + mechanism + verdict alignment).
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const res = evaluateConclusionDefense({
                        conclusionText: inquiryConclusion,
                        verdict: 'SUPPORTED',
                      });
                      setInquiryEval(res);
                      if (res.passed) {
                        onResearchReport();
                        const summaryStr = simulationSnapshot
                          ? Object.entries(simulationSnapshot.summaryMetrics)
                              .slice(0, 4)
                              .map(([k, v]) => `${k}=${v}`)
                              .join(', ')
                          : `Worked Example Output=${lesson.workedExample.output}`;
                        onSaveDossierEntry?.({
                          id: `lesson-res-${lesson.id}-${Date.now()}`,
                          title: `Module Inquiry: ${lesson.title}`,
                          mode: 'lesson-investigation',
                          lessonId: lesson.id,
                          hypothesis: inquiryHypothesis.trim(),
                          experimentDesign: `Lab ${lesson.labId} · Component: ${simulationSnapshot?.selectedComponent ?? lesson.title}`,
                          measuredSummary: summaryStr,
                          verdict: 'VERIFIED',
                          conclusionText: inquiryConclusion.trim(),
                          defenseScore: res.score,
                          createdAt: new Date().toISOString().slice(0, 10),
                        });
                      }
                    }}
                    className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Evaluate &amp; Publish to Research Dossier
                  </button>
                </div>

                {inquiryEval && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--line)]">
                    {inquiryEval.checklist.map((item) => (
                      <div key={item.criterion} className="studio-card-inset p-2.5 space-y-0.5">
                        <div
                          className={`font-semibold inline-flex items-center gap-1 ${
                            item.met ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                          }`}
                        >
                          {item.met ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {item.criterion}
                        </div>
                        <div className="text-[11px] text-[var(--muted)]">{item.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {savedDossier.filter((d) => d.lessonId === lesson.id).length > 0 && (
                <div className="studio-card p-4 space-y-2 text-xs">
                  <div className="font-display font-bold text-[var(--ink)]">
                    Recorded Inquiries for This Module
                  </div>
                  {savedDossier
                    .filter((d) => d.lessonId === lesson.id)
                    .map((entry) => (
                      <div key={entry.id} className="studio-card-inset p-3 space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-[var(--teal)]">{entry.measuredSummary}</span>
                          <span className="text-[var(--emerald)] font-bold">
                            {entry.verdict} · {entry.defenseScore}%
                          </span>
                        </div>
                        <p className="text-[var(--ink-2)]">{entry.conclusionText}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* RIGHT PANEL: Live Calculation, Symbol & Tensor Inspector */}
        {!rightCollapsed && (
          <aside className="lg:col-span-3 studio-card p-4 space-y-5 lg:sticky lg:top-[4.5rem]">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Live Tensor &amp; State Inspector
              </div>
              {onOpenTutor && (
                <button
                  type="button"
                  onClick={onOpenTutor}
                  className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-3 h-3 text-[var(--teal)]" />
                  Ask Tutor
                </button>
              )}
            </div>

            {simulationSnapshot ? (
              <div className="studio-card-inset p-3 space-y-2">
                <div className="text-xs font-semibold text-[var(--accent)]">
                  {simulationSnapshot.selectedComponent}
                </div>
                <div className="space-y-1 font-mono text-xs tabular-nums">
                  {Object.entries(simulationSnapshot.summaryMetrics).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-[var(--muted)]">{k}</span>
                      <span className="font-semibold text-[var(--ink)]">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg border border-dashed border-[var(--line-strong)] text-xs text-[var(--muted)]">
                Open Tab 02 (Math &amp; Live Lab) to stream live tensors and calculations here.
              </div>
            )}

            <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Equation Symbol Legend
              </div>
              {lesson.symbols.map((sym) => (
                <div key={sym.symbol} className="studio-card-inset p-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--accent)]">{sym.symbol}</span>
                    {sym.shapeOrUnit && (
                      <span className="font-mono text-[11px] text-[var(--muted)]">{sym.shapeOrUnit}</span>
                    )}
                  </div>
                  <div className="font-semibold text-[var(--ink)]">{sym.name}</div>
                  <div className="text-[var(--muted)]">{sym.meaning}</div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      <QuickKnowledgeCheckModal
        open={quickCheckOpen}
        lesson={lesson}
        alreadyCompleted={isLessonCompleted}
        onClose={() => setQuickCheckOpen(false)}
        onPassAndComplete={() => onMarkLessonCompleted?.(lesson.id, true)}
      />
    </div>
  );
};
