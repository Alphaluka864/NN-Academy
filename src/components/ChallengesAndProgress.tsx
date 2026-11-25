import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ENGINEERING_CHALLENGES } from '../data/challenges';
import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState, LabId } from '../types/academy';
import { ConceptRelationshipMap } from './ConceptRelationshipMap';
import { SkillTreeVisualization } from './SkillTreeVisualization';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../api/client';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  CAPSTONE_PROJECTS,
  COMPETENCE_RUBRIC_LEVELS,
  buildCompetencyCoverageMatrix,
  validateCurriculumGovernance,
} from '../engine/curriculumGovernance';
import { QualityAssurancePanel } from './QualityAssurancePanel';
import { OperationsReliabilityPanel } from './OperationsReliabilityPanel';
import { DeliveryBacklogPanel } from './DeliveryBacklogPanel';
import { EngineeringStandardsPanel } from './EngineeringStandardsPanel';
import { EnvironmentRunbookPanel } from './EnvironmentRunbookPanel';
import { ProductGovernancePanel } from './ProductGovernancePanel';
import { BadgesSection } from './BadgesSection';
import { CheckCircle2, ArrowRight, RotateCcw } from 'lucide-react';

interface ChallengesSectionProps {
  progress: AcademyProgressState;
  onLaunchLab: (labId: LabId) => void;
  onToggleChallenge: (challengeId: string) => void;
}

export const ChallengesSection: React.FC<ChallengesSectionProps> = ({
  progress,
  onLaunchLab,
  onToggleChallenge,
}) => {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="studio-card p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--ink)]">
            Engineering Challenges &amp; Research Laboratory
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Demonstrate applied competence by solving constrained architecture, gradient verification, failure recovery, and latency SLA tasks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onLaunchLab('research-lab')}
          className="btn-pop inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap shrink-0"
        >
          Open Controlled Research Lab
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {ENGINEERING_CHALLENGES.map((ch) => {
          const completed = progress.completedChallenges.includes(ch.id);
          return (
            <div
              key={ch.id}
              className="studio-card p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  <span className="font-mono">
                    Level {ch.levelNumber} · {ch.difficulty}
                  </span>
                  {completed && (
                    <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  )}
                </div>

                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  {ch.title}
                </h2>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  {ch.problemStatement}
                </p>

                <div className="studio-card-inset p-3 space-y-1">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Acceptance Criteria
                  </div>
                  <ul className="list-disc list-inside text-xs text-[var(--ink-2)] space-y-0.5">
                    {ch.acceptanceCriteria.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>

                <p className="text-xs text-[var(--muted)]">
                  Hint: {ch.hint}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => onLaunchLab(ch.recommendedLab)}
                  className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  Open Target Lab
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleChallenge(ch.id)}
                  className="btn-studio px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {completed ? 'Unmark Completed' : 'Mark Verified'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Document 13 §13: Structured Capstone Engineering Projects */}
      <section className="space-y-4 pt-2">
        <div className="studio-card p-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ink)]">
              Integrated Capstone Engineering Projects (4 Mastery Tiers)
            </h2>
            <p className="text-xs text-[var(--muted)] mt-1">
              Capstones integrate multiple competencies under realistic constraints and are evaluated on methodology, diagnostics, reproducibility, and communication—never model accuracy alone.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            {CAPSTONE_PROJECTS.length} capstone specifications
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {CAPSTONE_PROJECTS.map((cap) => (
            <div key={cap.id} className="studio-card p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--muted)]">
                  <span className="font-semibold text-[var(--teal)]">{cap.category}</span>
                  <span>Domains: {cap.competencyDomains.join(' · ')}</span>
                </div>
                <h3 className="font-display text-base font-bold text-[var(--ink)]">{cap.title}</h3>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">{cap.problemContext}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="studio-card-inset p-3 space-y-1">
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                      Baseline &amp; Dataset
                    </div>
                    <p className="text-[var(--ink-2)]">
                      <strong>Baseline:</strong> {cap.baseline}
                    </p>
                    <p className="text-[var(--muted)]">
                      <strong>Data:</strong> {cap.dataset}
                    </p>
                  </div>
                  <div className="studio-card-inset p-3 space-y-1">
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                      Required Deliverables
                    </div>
                    <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                      {cap.deliverables.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="studio-card-inset p-3 space-y-1 text-xs">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Multi-Factor Acceptance Criteria
                  </div>
                  <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                    {cap.acceptanceCriteria.map((ac) => (
                      <li key={ac}>{ac}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--line)]">
                <span className="text-[11px] font-mono text-[var(--muted)]">
                  Target Lab: {cap.recommendedLab}
                </span>
                <button
                  type="button"
                  onClick={() => onLaunchLab(cap.recommendedLab)}
                  className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  Launch Capstone Lab
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface LearnerCompetencyRecord {
  conceptSlug: string;
  conceptName: string;
  competencyLevel: string;
  evidenceCount: number;
  lastDemonstratedAt: string | null;
}

interface ProgressSectionProps {
  progress: AcademyProgressState;
  onOpenLesson: (lessonId: string) => void;
  onOpenLab: (labId: LabId) => void;
  onResetProgress: () => void;
}

export const ProgressSection: React.FC<ProgressSectionProps> = ({
  progress,
  onOpenLesson,
  onOpenLab,
  onResetProgress,
}) => {
  const { firebaseUser, authFetch } = useAuth();
  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';

  const competenciesQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.competencies(firebaseUser?.uid ?? null),
      queryFn: async () => {
        const res = await apiRequest<LearnerCompetencyRecord[]>(
          authFetch,
          '/api/v1/users/me/competencies'
        );
        return Array.isArray(res.data) ? res.data : [];
      },
      enabled: isBrowserSignedIn,
    },
    academyQueryClient
  );

  const viewedLessons = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.viewed).length;
  const masteredLessons = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.mastered).length;
  const practicalPassed = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.practicalPassed).length;
  const scoredLessons = ALL_LESSONS.map((l) => progress.lessons[l.id]?.quizScore).filter(
    (s): s is number => s !== null && s !== undefined
  );
  const avgQuizScore =
    scoredLessons.length > 0
      ? Math.round(scoredLessons.reduce((a, b) => a + b, 0) / scoredLessons.length)
      : null;
  const debuggingChallengesCount = progress.completedChallenges.filter(
    (c) => c.includes('cure-failure') || c.includes('backprop')
  ).length;

  const coverageMatrix = buildCompetencyCoverageMatrix(progress);
  const governanceReport = validateCurriculumGovernance();

  const progressDimensions = [
    {
      label: '1. Content Completion',
      metric: `${viewedLessons} / ${ALL_LESSONS.length} viewed`,
      note: 'Exposure only — does not establish mastery.',
      tone: viewedLessons > 0 ? ('nominal' as const) : ('warning' as const),
      status: viewedLessons > 0 ? 'Active' : 'Unstarted',
    },
    {
      label: '2. Assessment Performance',
      metric: avgQuizScore !== null ? `${avgQuizScore}% avg (${scoredLessons.length} graded)` : 'No quizzes graded',
      note: 'Requires ≥ 80% per module for mastery credit.',
      tone: avgQuizScore !== null && avgQuizScore >= 80 ? ('nominal' as const) : ('warning' as const),
      status: avgQuizScore !== null && avgQuizScore >= 80 ? 'Target Met' : 'Pending ≥80%',
    },
    {
      label: '3. Practical Implementation',
      metric: `${practicalPassed} / ${ALL_LESSONS.length} verified`,
      note: 'Validated by live simulation or code assertions.',
      tone: practicalPassed > 0 ? ('nominal' as const) : ('warning' as const),
      status: practicalPassed > 0 ? 'Verified' : 'Pending',
    },
    {
      label: '4. Debugging Ability',
      metric: `${debuggingChallengesCount} / 2 failure-recovery tasks`,
      note: 'Diagnosing gradient explosions, BCE domain errors, and instability.',
      tone: debuggingChallengesCount > 0 ? ('nominal' as const) : ('warning' as const),
      status: debuggingChallengesCount > 0 ? 'Demonstrated' : 'Pending',
    },
    {
      label: '5. Engineering Competence',
      metric: `${progress.completedChallenges.length} / ${ENGINEERING_CHALLENGES.length} challenges`,
      note: 'Constrained architecture, training, and SLA trade-offs.',
      tone: progress.completedChallenges.length > 0 ? ('nominal' as const) : ('warning' as const),
      status: progress.completedChallenges.length > 0 ? 'Verified' : 'Pending',
    },
    {
      label: '6. Research Competence',
      metric: `${progress.researchReportsCount} reports · ${progress.researchDossier?.length ?? 0} dossiers`,
      note: 'Falsifiable hypotheses, multi-seed ablations, and defended evidence.',
      tone: progress.researchReportsCount > 0 ? ('nominal' as const) : ('warning' as const),
      status: progress.researchReportsCount > 0 ? 'Published' : 'Pending',
    },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="studio-card p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--ink)]">
            Competence &amp; Mastery Tracker
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Mastery requires both practical simulation verification and ≥ 80% score on each module knowledge assessment. Content completion is tracked separately from verified competence.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetProgress}
          className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Progress
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono tabular-nums">
        <div className="studio-card p-4">
          <div className="text-xs font-sans text-[var(--muted)]">Lessons Mastered</div>
          <div className="text-2xl font-bold text-[var(--ink)] mt-1">
            {masteredLessons} / {ALL_LESSONS.length}
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs font-sans text-[var(--muted)]">Practical Labs Verified</div>
          <div className="text-2xl font-bold text-[var(--ink)] mt-1">
            {practicalPassed} / {ALL_LESSONS.length}
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs font-sans text-[var(--muted)]">Engineering Challenges</div>
          <div className="text-2xl font-bold text-[var(--ink)] mt-1">
            {progress.completedChallenges.length} / {ENGINEERING_CHALLENGES.length}
          </div>
        </div>
        <div className="studio-card p-4">
          <div className="text-xs font-sans text-[var(--muted)]">Research Reports</div>
          <div className="text-2xl font-bold text-[var(--ink)] mt-1">
            {progress.researchReportsCount}
          </div>
        </div>
      </div>

      {/* Milestone Achievement Badges */}
      <BadgesSection progress={progress} onOpenLesson={onOpenLesson} />

      {/* Six Independent Progress Dimensions (Document 12 §21.2) */}
      <section className="studio-card p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--ink)]">
            Six Independent Competence Dimensions (Completion ≠ Mastery)
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Each dimension measures a distinct engineering capability rather than collapsing everything into a single percentage.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {progressDimensions.map((dim) => (
            <div key={dim.label} className="studio-card-inset p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-display font-bold text-[var(--ink)]">{dim.label}</span>
                <NonColorStatusBadge tone={dim.tone} label={dim.status} />
              </div>
              <div className="text-sm font-mono font-bold tabular-nums text-[var(--ink)]">
                {dim.metric}
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-snug">{dim.note}</p>
            </div>
          ))}
        </div>

        {firebaseUser && (
          <div className="pt-3 border-t border-[var(--line)] space-y-2.5">
            <div className="text-xs font-display font-bold text-[var(--ink)]">
              Verified Backend Competency Evidence (PostgreSQL)
            </div>
            {competenciesQuery.isLoading ? (
              <StateNotice variant="loading" title="Loading competency records" message="Querying /api/v1/users/me/competencies..." />
            ) : competenciesQuery.isError ? (
              <StateNotice variant="error" title="Competency Sync Error" message="Unable to retrieve verified competency ledger." actionLabel="Retry" onAction={() => void competenciesQuery.refetch()} />
            ) : (competenciesQuery.data?.length ?? 0) === 0 ? (
              <StateNotice variant="empty" title="No Server Competency Evidence Recorded Yet" message="Complete practical labs or tutor assessments while signed in to persist evidence rows." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {competenciesQuery.data!.map((rec) => (
                  <div key={rec.conceptSlug} className="p-2.5 rounded-lg bg-[var(--sheet)] border border-[var(--line)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--ink)] truncate">{rec.conceptName}</div>
                      <div className="text-[11px] font-mono text-[var(--muted)]">
                        {rec.evidenceCount} evidence items
                      </div>
                    </div>
                    <NonColorStatusBadge
                      tone={rec.competencyLevel === 'MASTERED' || rec.competencyLevel === 'INDEPENDENT' ? 'nominal' : 'warning'}
                      label={rec.competencyLevel}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Document 13 §4, §11.3 & §15.3: 4-Level Competence Rubric & Competency Coverage Matrix */}
      <section className="studio-card p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Competency Coverage Matrix &amp; 4-Level Competence Rubric
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Connects every curriculum competency domain across concepts, lessons, laboratories, challenges, and capstones. Multi-evidence verification is mandatory to advance beyond Emerging.
            </p>
          </div>
          <NonColorStatusBadge
            tone={governanceReport.valid ? 'nominal' : 'warning'}
            label={
              governanceReport.valid
                ? `Governance Validated · 0 Cycles`
                : `${governanceReport.issues.length} Governance Issues`
            }
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {COMPETENCE_RUBRIC_LEVELS.map((tier) => (
            <div key={tier.numeric} className="studio-card-inset p-3 space-y-1">
              <div className="font-display font-bold text-[var(--ink)]">{tier.label}</div>
              <p className="text-[11px] text-[var(--ink-2)] leading-snug">{tier.summary}</p>
              <div className="text-[11px] font-mono text-[var(--muted)] pt-0.5">
                {tier.evidenceRequirement}
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Competency Domain</th>
                <th className="px-3.5 py-2.5 font-semibold">Coverage (Lessons / Labs / Capstones)</th>
                <th className="px-3.5 py-2.5 font-semibold">Demonstrated Evidence</th>
                <th className="px-3.5 py-2.5 font-semibold">Rubric Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {coverageMatrix.map((row) => (
                <tr key={row.domainId} className="align-top">
                  <td className="px-3.5 py-3">
                    <div className="font-semibold text-[var(--ink)]">{row.domainTitle}</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5 max-w-md">
                      {row.description}
                    </div>
                  </td>
                  <td className="px-3.5 py-3 font-mono tabular-nums text-[var(--ink-2)]">
                    <div>
                      {row.lessonIds.length} lessons · {row.labIds.length} labs · {row.projectIds.length} capstones
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">
                      {row.concepts.length} concepts · {row.assessmentCount} assessments
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-[var(--ink-2)]">
                    <div className="font-mono tabular-nums">{row.evidenceSummary}</div>
                    {row.masteryBlockedReason && (
                      <div className="text-[11px] text-[var(--amber)] mt-0.5">
                        {row.masteryBlockedReason}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-3">
                    <NonColorStatusBadge
                      tone={row.rubricNumeric >= 3 ? 'nominal' : 'warning'}
                      label={row.rubricLevel}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="studio-card-inset p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--muted)]">
          <span>
            Curriculum Integrity Audit: {governanceReport.totalLevels} stages · {governanceReport.totalLessons} lessons · {governanceReport.totalObjectives} traced measurable objectives
          </span>
          <span className="text-[var(--ink)] font-semibold">
            Measurable Objectives: {governanceReport.measurableObjectivesPct}% · Failure Analysis: {governanceReport.failureAnalysisCoveragePct}% · Circular Dependencies: {governanceReport.circularPrerequisiteCount}
          </span>
        </div>
      </section>

      <SkillTreeVisualization
        progress={progress}
        onOpenLesson={onOpenLesson}
        onOpenLab={onOpenLab}
      />

      <ConceptRelationshipMap
        progress={progress}
        onStartLesson={onOpenLesson}
        onOpenLab={onOpenLab}
      />

      <QualityAssurancePanel />

      <OperationsReliabilityPanel />

      <DeliveryBacklogPanel />

      <EngineeringStandardsPanel />

      <EnvironmentRunbookPanel />

      <ProductGovernancePanel />

      {(progress.researchDossier?.length ?? 0) > 0 && (
        <div className="studio-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Published Research Dossier ({progress.researchDossier?.length ?? 0})
            </h2>
            <button
              type="button"
              onClick={() => onOpenLab('research-lab')}
              className="text-xs font-semibold text-[var(--teal)] hover:underline"
            >
              Open Research Lab →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {(progress.researchDossier ?? []).map((entry) => (
              <div key={entry.id} className="studio-card-inset p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-bold text-[var(--ink)]">{entry.title}</span>
                  <span className="font-mono text-[11px] font-bold text-[var(--emerald)]">
                    {entry.verdict} · Rigor {entry.defenseScore}%
                  </span>
                </div>
                <div className="font-mono text-[11px] text-[var(--teal)]">{entry.measuredSummary}</div>
                <p className="text-[var(--ink-2)] leading-relaxed">{entry.conclusionText}</p>
                <div className="text-[11px] text-[var(--muted)] font-mono">
                  {entry.experimentDesign} · {entry.createdAt}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="studio-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Level &amp; Module</th>
                <th className="px-4 py-3 font-semibold">Practical Lab</th>
                <th className="px-4 py-3 font-semibold">Quiz Score</th>
                <th className="px-4 py-3 font-semibold">Mastery Status</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {CURRICULUM_LEVELS.flatMap((lvl) =>
                lvl.lessons.map((l) => {
                  const p = progress.lessons[l.id];
                  return (
                    <tr key={l.id} className="hover:bg-[var(--card-2)]/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--ink)]">{l.title}</div>
                        <div className="text-[var(--muted)]">Level {lvl.levelNumber}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {p?.practicalPassed ? (
                          <span className="text-[var(--emerald)] font-semibold">Verified</span>
                        ) : (
                          <span className="text-[var(--muted)]">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[var(--ink)]">
                        {p?.quizScore !== null && p?.quizScore !== undefined ? `${p.quizScore}%` : '—'}
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {p?.mastered ? (
                          <span className="text-[var(--emerald)]">Mastered</span>
                        ) : p?.completed ? (
                          <span className="text-[var(--teal)]">Completed</span>
                        ) : p?.viewed ? (
                          <span className="text-[var(--amber)]">In Progress</span>
                        ) : (
                          <span className="text-[var(--muted)]">Not Started</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenLesson(l.id)}
                          className="text-[var(--teal)] font-bold hover:underline"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
