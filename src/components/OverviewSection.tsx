import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState, LabId, NavSection } from '../types/academy';
import { ConceptRelationshipMap } from './ConceptRelationshipMap';
import {
  ExecutionEnvironmentBadge,
  NonColorStatusBadge,
  StateNotice,
} from './ui/DesignSystem';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, listCloudExperiments } from '../api/client';
import { fetchTutorRecommendations } from '../api/assistant';
import { ExecutionJobSummary } from '../api/execution';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import { sanitizeTextDisplay } from '../utilities/safeRender';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Sun,
  Moon,
  Layers,
  Cpu,
  FlaskConical,
  BookOpen,
  Code2,
  Microscope,
  Compass,
} from 'lucide-react';

interface OverviewSectionProps {
  progress: AcademyProgressState;
  isDark: boolean;
  onToggleTheme: () => void;
  onStartLesson: (lessonId: string) => void;
  onOpenLab: (labId: LabId) => void;
  onNavigate: (section: NavSection) => void;
}

function getLevelFolderColor(levelNumber: number): { fill: string; stroke: string } {
  if (levelNumber <= 1) return { fill: '#d5b07a', stroke: '#a4824e' };
  if (levelNumber <= 5) return { fill: '#2a9d8f', stroke: '#1d7066' };
  if (levelNumber <= 10) return { fill: '#e8834d', stroke: '#b8602f' };
  if (levelNumber === 11) return { fill: '#7c63d0', stroke: '#5a43a6' };
  return { fill: '#3fa456', stroke: '#2a7a3d' };
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  progress,
  isDark,
  onToggleTheme,
  onStartLesson,
  onOpenLab,
  onNavigate,
}) => {
  const { firebaseUser, authFetch } = useAuth();
  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';

  const recentJobsQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.executionJobs(firebaseUser?.uid ?? null),
      queryFn: async () => {
        const res = await apiRequest<ExecutionJobSummary[]>(
          authFetch,
          '/api/v1/execution-jobs?limit=4&sort=-submitted_at'
        );
        return Array.isArray(res.data) ? res.data : [];
      },
      enabled: isBrowserSignedIn,
    },
    academyQueryClient
  );

  const recentExpsQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.experiments(firebaseUser?.uid ?? null),
      queryFn: () => listCloudExperiments(authFetch),
      enabled: isBrowserSignedIn,
    },
    academyQueryClient
  );

  const recommendationsQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.recommendations(firebaseUser?.uid ?? null),
      queryFn: () => fetchTutorRecommendations(authFetch),
      enabled: isBrowserSignedIn,
    },
    academyQueryClient
  );

  const viewedCount = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.viewed).length;
  const practicalPassedCount = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.practicalPassed).length;
  const masteredCount = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.mastered).length;
  const masteryPct = Math.round((masteredCount / ALL_LESSONS.length) * 100);
  const completionPct = Math.round((viewedCount / ALL_LESSONS.length) * 100);

  // Recommend next unmastered lesson with concrete diagnostic reasoning
  const nextLesson =
    ALL_LESSONS.find((l) => !progress.lessons[l.id]?.mastered) ?? ALL_LESSONS[0];
  const nextLessonState = progress.lessons[nextLesson.id];
  const recommendationReason = !nextLessonState?.viewed
    ? `Prerequisites satisfied for Level ${nextLesson.levelNumber}; complete conceptual grounding and live lab validation.`
    : !nextLessonState?.practicalPassed
      ? `Viewed without practical lab verification yet — run ${nextLesson.labId} checks to prove applied skill.`
      : `Practical verified; score ≥ 80% on the ${nextLesson.title} assessment to earn full mastery.`;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Workspace Utility Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div className="text-xs font-medium text-[var(--muted)]">
          Neural Network Engineering Academy · 16 Progressive Levels · Real-Time Computational Laboratories
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="btn-studio inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {isDark ? 'Light Studio Paper' : 'Dark Charcoal Theme'}
        </button>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--ink)] [text-wrap:balance]">
              Learn neural networks by{' '}
              <span className="brand-highlight">manipulating their mathematics</span> live
            </h1>
            <p className="text-base sm:text-lg text-[var(--ink-2)] leading-relaxed max-w-2xl">
              From single artificial neurons and manual chain-rule backpropagation to convolutional kernels, transformer attention matrices, and production MLOps latency budgets—every concept pairs mathematical derivations with live, inspectable computation.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartLesson(nextLesson.id)}
                className="btn-pop inline-flex items-center gap-2 px-5 py-2.5 text-sm whitespace-nowrap shrink-0"
              >
                Continue: {nextLesson.title}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenLab('backprop')}
                className="btn-studio inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Open Backprop Engine
              </button>
            </div>
            <div className="studio-card-inset px-3.5 py-2.5 text-xs text-[var(--ink-2)] flex items-start gap-2">
              <Compass className="w-4 h-4 text-[var(--teal)] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <span className="font-semibold text-[var(--ink)]">Recommended Next Step:</span>{' '}
                {recommendationReason}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Architectural Quick-Launch Matrix */}
        <div className="lg:col-span-5 studio-card p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Direct Laboratory Access
            </div>
            <h2 className="font-display text-xl font-bold text-[var(--ink)] mt-1">
              Synchronized Computational Engines
            </h2>
          </div>

          <div className="space-y-2.5">
            {[
              {
                lab: 'neuron' as LabId,
                icon: Cpu,
                title: 'Artificial Neuron & Hyperplane Lab',
                meta: 'Weighted sum · Bias · Step / Sigmoid / ReLU',
              },
              {
                lab: 'network-builder' as LabId,
                icon: Layers,
                title: 'Visual MLP Builder & XOR Trainer',
                meta: 'Live decision boundary · Parameter counter',
              },
              {
                lab: 'transformer-lab' as LabId,
                icon: FlaskConical,
                title: 'Transformer Self-Attention Lab',
                meta: 'Q/K/V matrices · Scaled dot-product · Causal mask',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.lab}
                  type="button"
                  onClick={() => onOpenLab(item.lab)}
                  className="studio-card-inset w-full text-left p-3.5 hover:border-[var(--ink)] transition-colors flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-1.5 rounded-md bg-[var(--sheet)] border border-[var(--line-strong)] text-[var(--teal)] mt-0.5 shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[var(--muted)] truncate">
                        {item.meta}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--muted)] group-hover:text-[var(--ink)] shrink-0 transition-colors" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Four Integrated Engine Experiences (Document 12 §5 & §2.1 Principle 7) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ink)]">
              Four Integrated Engineering Environments
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Browser mathematical simulations and isolated server Python/PyTorch workers remain explicitly separated across every workflow.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              title: 'Learning Engine',
              desc: '16 progressive levels pairing first-principles problem context, worked derivations, and ≥80% mastery assessments.',
              env: 'theoretical_estimate' as const,
              cta: 'Open Curriculum',
              icon: BookOpen,
              onClick: () => onNavigate('curriculum'),
            },
            {
              title: 'Simulation Engine',
              desc: 'Row-major Float64 browser simulations with step-by-step execution inspector and finite-difference grad checks.',
              env: 'browser_simulation' as const,
              cta: 'Open Simulation Lab',
              icon: FlaskConical,
              onClick: () => onOpenLab('simulation-engine'),
            },
            {
              title: 'Engineering Engine',
              desc: '8-stage Python/PyTorch IDE running on isolated sandbox workers with AST gating, variable probe, and artifacts.',
              env: 'python_worker' as const,
              cta: 'Open Python IDE',
              icon: Code2,
              onClick: () => onNavigate('workspace'),
            },
            {
              title: 'Research Engine',
              desc: 'Hypothesis registration, multi-seed ablation sweeps, statistical comparisons, and defended conclusion dossiers.',
              env: 'browser_simulation' as const,
              cta: 'Open Research Lab',
              icon: Microscope,
              onClick: () => onOpenLab('research-lab'),
            },
          ].map((eng) => {
            const Icon = eng.icon;
            return (
              <div key={eng.title} className="studio-card p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-display text-sm font-bold text-[var(--ink)]">
                      <Icon className="w-4 h-4 text-[var(--teal)] shrink-0" />
                      <span>{eng.title}</span>
                    </div>
                  </div>
                  <ExecutionEnvironmentBadge kind={eng.env} />
                  <p className="text-xs text-[var(--ink-2)] leading-relaxed">{eng.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={eng.onClick}
                  className="btn-studio w-full py-1.5 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {eng.cta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Completion vs. Mastery Separation Strip (Document 12 §21.2) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="studio-card p-4">
          <div className="text-xs text-[var(--muted)]">Content Completion (Viewed)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--ink)] mt-1">
            {viewedCount}/{ALL_LESSONS.length}{' '}
            <span className="text-sm font-normal text-[var(--muted)]">({completionPct}%)</span>
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs text-[var(--muted)]">Practical Labs Verified</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--ink)] mt-1">
            {practicalPassedCount}/{ALL_LESSONS.length}
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs text-[var(--muted)]">Verified Mastery (Lab + ≥80%)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--ink)] mt-1">
            {masteredCount}/{ALL_LESSONS.length}{' '}
            <span className="text-sm font-normal text-[var(--muted)]">({masteryPct}%)</span>
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs text-[var(--muted)]">Challenges &amp; Research Reports</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--ink)] mt-1">
            {progress.completedChallenges.length}/8{' '}
            <span className="text-sm font-normal text-[var(--muted)]">· {progress.researchReportsCount} reports</span>
          </div>
        </div>
      </section>

      {/* Live Backend Execution, Experiment & Adaptive Recommendations Panel (Signed-in TanStack Query) */}
      {firebaseUser && (
        <section className="studio-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--ink)]">
                Recent Server Executions, Saved Experiments &amp; Adaptive Guidance
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Synchronized via TanStack Query from PostgreSQL /api/v1 endpoints.
              </p>
            </div>
            <ExecutionEnvironmentBadge kind="python_worker" detail="Cloud SQL Telemetry" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">Recent Worker Jobs</div>
              {recentJobsQuery.isLoading ? (
                <StateNotice variant="loading" title="Loading jobs" message="Querying execution queue..." />
              ) : recentJobsQuery.isError ? (
                <StateNotice variant="error" title="Job Telemetry Unavailable" message="Could not load recent execution jobs." actionLabel="Retry" onAction={() => void recentJobsQuery.refetch()} />
              ) : (recentJobsQuery.data?.length ?? 0) === 0 ? (
                <StateNotice variant="empty" title="No Python Jobs Yet" message="Run any script in the Python Workspace to record telemetry." actionLabel="Open IDE" onAction={() => onNavigate('workspace')} />
              ) : (
                <div className="space-y-1.5 font-mono">
                  {recentJobsQuery.data!.slice(0, 3).map((job) => (
                    <div key={job.jobId} className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)] flex items-center justify-between gap-2">
                      <span className="truncate text-[var(--ink)]">{job.datasetId} · {job.runtimeProfileId ?? 'python'}</span>
                      <NonColorStatusBadge
                        tone={job.state === 'COMPLETED' ? 'nominal' : job.state === 'RUNNING' ? 'running' : 'warning'}
                        label={job.state}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">Cloud Experiments</div>
              {recentExpsQuery.isLoading ? (
                <StateNotice variant="loading" title="Loading experiments" message="Fetching experiment registry..." />
              ) : recentExpsQuery.isError ? (
                <StateNotice variant="error" title="Experiments Unavailable" message="Could not load saved experiments." actionLabel="Retry" onAction={() => void recentExpsQuery.refetch()} />
              ) : (recentExpsQuery.data?.length ?? 0) === 0 ? (
                <StateNotice variant="empty" title="No Saved Cloud Runs" message="Save any run from Python Workspace or Research Lab." />
              ) : (
                <div className="space-y-1.5">
                  {recentExpsQuery.data!.slice(0, 3).map((exp) => (
                    <div key={exp.id} className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                      <div className="font-semibold text-[var(--ink)] truncate">{sanitizeTextDisplay(exp.title, 80)}</div>
                      <div className="text-[11px] font-mono text-[var(--muted)]">
                        {exp.datasetId} · seed {exp.seed} · {exp.status}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">Adaptive Next-Step Plan</div>
              {recommendationsQuery.isLoading ? (
                <StateNotice variant="loading" title="Analyzing competencies" message="Evaluating demonstrated evidence..." />
              ) : recommendationsQuery.isError ? (
                <StateNotice variant="error" title="Recommendations Unavailable" message="Could not load adaptive plan." actionLabel="Retry" onAction={() => void recommendationsQuery.refetch()} />
              ) : (recommendationsQuery.data?.recommendations.length ?? 0) === 0 ? (
                <StateNotice variant="empty" title="Baseline Path Active" message={recommendationReason} />
              ) : (
                <div className="space-y-1.5">
                  {recommendationsQuery.data!.recommendations.slice(0, 2).map((rec) => (
                    <div key={rec.id} className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)] space-y-0.5">
                      <div className="font-mono text-[11px] font-semibold text-[var(--teal)]">
                        {rec.targetId}
                      </div>
                      <p className="text-[11px] text-[var(--ink-2)] leading-snug">
                        {sanitizeTextDisplay(rec.explanation, 160)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Big Picture Recharts Concept-to-Laboratory Map */}
      <ConceptRelationshipMap
        progress={progress}
        onStartLesson={onStartLesson}
        onOpenLab={onOpenLab}
      />

      {/* Interactive 16-Level Learning Roadmap */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-[var(--ink)]">
              16-Level Engineering Roadmap
            </h2>
            <p className="text-sm text-[var(--muted)] mt-1">
              Mastery-based progression: complete practical simulation checks and knowledge assessments in each module.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('curriculum')}
            className="btn-studio px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Open Three-Panel Workspace
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {CURRICULUM_LEVELS.map((level) => {
            const levelMastered = level.lessons.every((l) => progress.lessons[l.id]?.mastered);
            const prereqMet = level.prerequisites.every((pNum) => {
              const pLevel = CURRICULUM_LEVELS.find((c) => c.levelNumber === pNum);
              return pLevel ? pLevel.lessons.every((l) => progress.lessons[l.id]?.mastered) : true;
            });
            const folderColor = getLevelFolderColor(level.levelNumber);

            return (
              <div
                key={level.id}
                className="studio-card p-4 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-[var(--ink-2)]">
                      <svg width="14" height="11" viewBox="0 0 20 16" aria-hidden="true">
                        <path
                          d="M1 3a2 2 0 0 1 2-2h4.2l2 2H17a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3Z"
                          fill={folderColor.fill}
                          stroke={folderColor.stroke}
                          strokeWidth="1.2"
                        />
                      </svg>
                      Level {level.levelNumber}
                    </span>
                    {levelMastered ? (
                      <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Mastered
                      </span>
                    ) : !prereqMet ? (
                      <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                        <Lock className="w-3.5 h-3.5" /> Prereq: L{level.prerequisites.join(', L')}
                      </span>
                    ) : (
                      <span>
                        {level.lessons.length} {level.lessons.length === 1 ? 'Lesson' : 'Lessons'}
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-display font-bold text-[var(--ink)] leading-snug">
                    {level.title.replace(/^Level \d+:\s*/, '')}
                  </h3>
                  <p className="text-xs text-[var(--muted)] line-clamp-2 leading-relaxed">
                    {level.objective}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--line)]">
                  <button
                    type="button"
                    onClick={() => onStartLesson(level.lessons[0].id)}
                    className="text-xs font-bold text-[var(--teal)] hover:underline whitespace-nowrap shrink-0"
                  >
                    Open Lesson
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLab(level.primaryLabId)}
                    className="btn-studio px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    Launch Lab
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

