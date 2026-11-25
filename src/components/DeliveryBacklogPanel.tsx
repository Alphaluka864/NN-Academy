import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Layers,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getDeliveryPlanOverview } from '../engine/deliveryGovernance';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  fetchDeliveryPlan,
  fetchDeliveryReadiness,
  isDeliveryForbiddenError,
  triggerCoreMvpLoopVerification,
} from '../api/delivery';
import {
  BacklogPriority,
  CoreMvpLoopVerificationReport,
  WorkstreamId,
} from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

type DeliveryTab = 'milestones' | 'backlog' | 'governance';

export interface DeliveryBacklogPanelProps {
  initialTab?: DeliveryTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

export const DeliveryBacklogPanel: React.FC<DeliveryBacklogPanelProps> = ({
  initialTab = 'milestones',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<DeliveryTab>(initialTab);
  const [workstreamFilter, setWorkstreamFilter] = useState<'ALL' | WorkstreamId>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | BacklogPriority>('ALL');
  const [loopReport, setLoopReport] = useState<CoreMvpLoopVerificationReport | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';
  const isPrivileged =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');

  const localPlan = useMemo(() => getDeliveryPlanOverview(), []);

  const planQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.deliveryPlan(),
      queryFn: () => fetchDeliveryPlan(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const readinessQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.deliveryReadiness(firebaseUser?.uid ?? null),
      queryFn: () => fetchDeliveryReadiness(authFetch),
      enabled: isBrowserSignedIn && !simulatedState,
    },
    academyQueryClient
  );

  const verifyLoopMutation = useMutation(
    {
      mutationFn: () => triggerCoreMvpLoopVerification(authFetch),
      onSuccess: (report) => {
        setAccessDeniedMessage(null);
        setLoopReport(report);
        void academyQueryClient.invalidateQueries({
          queryKey: ACADEMY_QUERY_KEYS.deliveryReadiness(firebaseUser?.uid ?? null),
        });
      },
      onError: (err) => {
        if (isDeliveryForbiddenError(err)) {
          setAccessDeniedMessage(
            'Executing audited Core MVP Loop verification requires Instructor or Admin privileges (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const plan = planQuery.data ?? localPlan;
  const readiness = readinessQuery.data ?? null;

  const filteredBacklog = useMemo(() => {
    return plan.backlogItems.filter((item) => {
      if (workstreamFilter !== 'ALL' && item.workstream !== workstreamFilter) return false;
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [plan.backlogItems, workstreamFilter, priorityFilter]);

  const headerTone =
    readiness?.overallStatus === 'MVP_VERIFIED'
      ? 'nominal'
      : readiness?.overallStatus === 'STAGING_READY_WITH_LIMITS'
        ? 'warning'
        : readiness?.overallStatus === 'INCOMPLETE'
          ? 'error'
          : plan.dependencyDagValid
            ? 'nominal'
            : 'error';

  const headerBadgeLabel = readiness
    ? `Milestones: ${readiness.mvpMilestonesVerifiedCount}/${readiness.totalMilestonesCount} (${readiness.overallStatus})`
    : `DAG Valid · ${plan.milestones.length} Milestones · ${plan.sprints.length} Sprints`;

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-label="Implementation backlog, milestones and MVP readiness console"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              MVP Delivery Backlog, Milestones &amp; Core Loop Readiness
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Outcome-based execution roadmap across Workstreams A–G, dependency-validated milestones M0–M10, Sprint 0–15 vertical slices, and live Core Learning &amp; Engineering Loop verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge tone={headerTone} label={headerBadgeLabel} />
          {isBrowserSignedIn && (
            <button
              type="button"
              disabled={verifyLoopMutation.isPending || !isPrivileged}
              onClick={() => verifyLoopMutation.mutate()}
              title={
                isPrivileged
                  ? 'Run end-to-end live verification across curriculum DAG, simulation math, Python worker, object storage, and competency gates'
                  : 'Requires Instructor or Admin role'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isPrivileged ? 'btn-pop' : 'btn-studio opacity-60 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              {verifyLoopMutation.isPending ? 'Verifying Core Loop...' : 'Verify Core MVP Loop'}
            </button>
          )}
        </div>
      </div>

      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Evaluating Live Milestone Readiness"
          message="Probing PostgreSQL connectivity, object storage writes, math checks, curriculum DAG, and Python worker isolation..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Live Delivery Readiness Probe Unavailable"
          message="Unable to load /api/v1/delivery/readiness. Structural delivery plan and backlog specifications remain inspectable."
        />
      )}
      {(simulatedState === 'restricted' || accessDeniedMessage) && (
        <StateNotice
          variant="empty"
          title="Audited Core Loop Execution Restricted"
          message={
            accessDeniedMessage ||
            'Sign in with an Instructor or Admin account to run POST /api/v1/delivery/verify-loop against live infrastructure.'
          }
        />
      )}

      {!simulatedState && readinessQuery.isLoading && isBrowserSignedIn && (
        <StateNotice
          variant="loading"
          title="Probing Live Milestone Evidence"
          message="Checking live database, storage, simulation, curriculum, and worker capabilities..."
        />
      )}
      {!simulatedState && readinessQuery.isError && (
        <StateNotice
          variant="error"
          title="Milestone Probe Failed"
          message="Failed to evaluate /api/v1/delivery/readiness."
          actionLabel="Retry"
          onAction={() => void readinessQuery.refetch()}
        />
      )}

      <div
        role="tablist"
        aria-label="Delivery governance sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'milestones', label: 'Milestones & Core Loop' },
            { id: 'backlog', label: 'Sprint Backlog & MVP Scope' },
            { id: 'governance', label: 'Governance, Risks & DoD' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'btn-pop'
                  : 'btn-studio text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'milestones' && (
        <div className="space-y-4">
          {readiness ? (
            <div className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
              <div className="flex flex-wrap items-center gap-3 text-[var(--ink)]">
                <span>
                  Environment: <strong>{readiness.evidenceMetrics.environmentName}</strong>
                </span>
                <span>
                  DB:{' '}
                  <strong>
                    {readiness.evidenceMetrics.databaseConnected ? 'CONNECTED' : 'FALLBACK/OFFLINE'}
                  </strong>
                </span>
                <span>
                  Math:{' '}
                  <strong>
                    {readiness.evidenceMetrics.mathChecksPassed}/
                    {readiness.evidenceMetrics.mathChecksTotal}
                  </strong>
                </span>
                <span>
                  Curriculum:{' '}
                  <strong>
                    {readiness.evidenceMetrics.curriculumLessonsCount} lessons (
                    {readiness.evidenceMetrics.curriculumCyclesCount} cycles)
                  </strong>
                </span>
              </div>
              <div className="text-[var(--teal)]">
                Worker:{' '}
                {readiness.evidenceMetrics.pythonWorkerAvailable ? 'AVAILABLE' : 'UNAVAILABLE'} ·
                Docker: {readiness.evidenceMetrics.dockerAvailable ? 'YES' : 'HOST SANDBOX'}
              </div>
            </div>
          ) : (
            <StateNotice
              variant="empty"
              title="Live Evidence Probes Require Sign-In"
              message="Sign in to view live M0–M10 milestone statuses from /api/v1/delivery/readiness. Milestone dependency graph and all 11 Core Loop steps remain inspectable below."
            />
          )}

          {loopReport && (
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--ink)]">
                  End-to-End Core MVP Loop Verification ({loopReport.totalDurationMs}ms)
                </span>
                <NonColorStatusBadge
                  tone={loopReport.overallPassed ? 'nominal' : 'error'}
                  label={loopReport.overallPassed ? 'CORE LOOP VERIFIED' : 'CORE LOOP FAILURE'}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {loopReport.steps.map((step) => (
                  <div key={step.id} className="studio-card p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{step.stepLabel}</span>
                      {step.passed ? (
                        <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-mono font-semibold tabular-nums whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {step.durationMs}ms
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--error)] font-mono font-semibold whitespace-nowrap shrink-0">
                          <XCircle className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--muted)]">{step.evidence}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Release Milestones M0–M10 ({plan.dependencyDagValid ? 'Acyclic DAG Verified' : 'DAG Cycle Detected'})
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {plan.milestones.map((def) => {
                const live = readiness?.milestones.find((m) => m.id === def.id);
                const statusLabel = live ? live.status : 'SPEC_DEFINED';
                const tone =
                  live?.status === 'VERIFIED'
                    ? 'nominal'
                    : live?.status === 'CONDITIONAL'
                      ? 'warning'
                      : live?.status === 'PENDING'
                        ? 'error'
                        : 'nominal';
                return (
                  <div key={def.id} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[var(--ink)]">
                        {def.id} · Sprints {def.targetSprints.join(', ')}
                      </span>
                      <NonColorStatusBadge tone={tone} label={statusLabel} />
                    </div>
                    <p className="font-semibold text-[var(--ink-2)]">{def.outcome}</p>
                    <div className="font-mono text-[11px] text-[var(--muted)]">
                      Depends on: {def.dependsOn.length > 0 ? def.dependsOn.join(', ') : 'None (Root)'}
                    </div>
                    {live && (
                      <div className="text-[11px] text-[var(--teal)] leading-relaxed">
                        {live.evidenceSummary}
                      </div>
                    )}
                    {live?.limitationsOrBlockers && (
                      <div className="text-[11px] text-[var(--amber)] leading-relaxed">
                        Limitation: {live.limitationsOrBlockers}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold text-[var(--ink)]">
              11-Step Core Learning &amp; Engineering Loop (§2.2)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {plan.coreEngineeringLoop.map((step) => (
                <div key={step.stepNumber} className="studio-card-inset p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-[var(--ink)] tabular-nums">
                      Step {step.stepNumber}. {step.label}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--teal)]">
                      {step.academySurface}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-2)]">{step.description}</p>
                  <div className="font-mono text-[10px] text-[var(--muted)]">
                    {step.verifyingModule}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'backlog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 studio-card-inset p-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--muted)] mr-1">Workstream:</span>
              {(['ALL', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const).map((ws) => (
                <button
                  key={ws}
                  type="button"
                  onClick={() => setWorkstreamFilter(ws)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                    workstreamFilter === ws ? 'btn-pop' : 'btn-studio text-[var(--muted)]'
                  }`}
                >
                  {ws}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--muted)] mr-1">Priority:</span>
              {(['ALL', 'P0', 'P1', 'P2', 'P3'] as const).map((pr) => (
                <button
                  key={pr}
                  type="button"
                  onClick={() => setPriorityFilter(pr)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                    priorityFilter === pr ? 'btn-pop' : 'btn-studio text-[var(--muted)]'
                  }`}
                >
                  {pr}
                </button>
              ))}
            </div>
          </div>

          {filteredBacklog.length === 0 ? (
            <StateNotice
              variant="empty"
              title="No Backlog Items Match Active Filters"
              message="Reset the Workstream or Priority filters to inspect all outcome-based backlog items."
            />
          ) : (
            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Backlog Item &amp; Doc</th>
                    <th className="px-3.5 py-2.5 font-semibold">Priority / Stream</th>
                    <th className="px-3.5 py-2.5 font-semibold">Problem &amp; Expected Outcome</th>
                    <th className="px-3.5 py-2.5 font-semibold">Verification &amp; Security</th>
                    <th className="px-3.5 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredBacklog.map((item) => (
                    <tr key={item.backlogId} className="align-top">
                      <td className="px-3.5 py-3 space-y-1">
                        <div className="font-mono font-bold text-[var(--ink)]">
                          {item.backlogId} · Sprint {item.sprintNumber}
                        </div>
                        <div className="font-semibold text-[var(--ink-2)]">{item.title}</div>
                        <div className="font-mono text-[10px] text-[var(--teal)]">
                          {item.relatedDocument} · {item.milestoneId}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 font-mono text-[11px] space-y-1 tabular-nums">
                        <div className="font-bold text-[var(--ink)]">{item.priority}</div>
                        <div className="text-[var(--muted)]">Stream {item.workstream}</div>
                        <div className="text-[var(--muted)]">{item.estimatedEffort}</div>
                      </td>
                      <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1 max-w-md">
                        <div>
                          <strong>Problem:</strong> {item.problem}
                        </div>
                        <div>
                          <strong>Outcome:</strong> {item.expectedOutcome}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-[11px] text-[var(--muted)] space-y-1 max-w-sm">
                        <div className="text-[var(--ink-2)]">
                          <strong>Tests:</strong> {item.testingRequirements}
                        </div>
                        <div>
                          <strong>Security:</strong> {item.securityConsiderations}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <NonColorStatusBadge
                          tone={
                            item.status === 'VERIFIED'
                              ? 'nominal'
                              : item.status === 'CONDITIONAL'
                                ? 'warning'
                                : 'offline'
                          }
                          label={item.status}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                MVP Core Scope ({plan.mvpScope.length} Capabilities · §3.3)
              </div>
              <div className="space-y-1.5 text-[11px]">
                {plan.mvpScope.map((m) => (
                  <div
                    key={m.id}
                    className="border-t border-[var(--line)] pt-1.5 flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-[var(--ink-2)]">
                        {m.id} · {m.capability}
                      </div>
                      <div className="font-mono text-[var(--muted)]">
                        {m.implementedEndpointOrModule}
                      </div>
                    </div>
                    <span className="font-mono text-[var(--teal)] shrink-0">
                      {m.priority} · {m.milestoneId}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                Explicit MVP Non-Goals &amp; Post-MVP Deferred Stages (§3.4 &amp; §31)
              </div>
              <div className="space-y-2 text-[11px]">
                {plan.mvpNonGoals.map((ng) => (
                  <div key={ng.id} className="border-t border-[var(--line)] pt-1.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">
                        {ng.id} · {ng.capability}
                      </span>
                      <span className="font-mono text-[var(--amber)] shrink-0">
                        {ng.deferredStage}
                      </span>
                    </div>
                    <div className="text-[var(--muted)]">{ng.rationale}</div>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--line)] pt-2.5 space-y-1.5">
                <div className="font-semibold text-[var(--ink)]">
                  Post-MVP Evolution Stages A–E (§31)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {plan.postMvpRoadmap.map((st) => (
                    <div key={st.stage} className="studio-card p-2.5 space-y-0.5 text-[11px]">
                      <div className="font-mono font-bold text-[var(--teal)]">
                        {st.stage}: {st.title}
                      </div>
                      <div className="text-[var(--muted)]">{st.items.join(' · ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold text-[var(--ink)]">
              Sprint Execution Schedule (Sprints 0–15 · §9–§24)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {plan.sprints.map((sp) => (
                <div key={sp.sprintNumber} className="studio-card-inset p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[var(--ink)]">{sp.title}</span>
                    <span className="font-mono text-[10px] text-[var(--teal)] shrink-0">
                      {sp.priority} · {sp.milestoneId}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-2)]">{sp.objective}</p>
                  <div className="text-[10px] font-mono text-[var(--muted)]">
                    Gate: {sp.acceptanceCriteria}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'governance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Definition of Ready (§26) &amp; Vertical Slice (§28)
              </div>
              <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                {plan.definitionOfReady.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className="border-t border-[var(--line)] pt-2.5 space-y-1">
                <div className="font-semibold text-[var(--ink)]">End-to-End Vertical Slice Flow</div>
                <ol className="list-decimal list-inside text-[11px] font-mono text-[var(--muted)] space-y-0.5">
                  {plan.verticalSliceExample.map((vs) => (
                    <li key={vs}>{vs}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                10-Point Definition of Done (§27)
              </div>
              <div className="space-y-1.5 text-[11px]">
                {plan.definitionOfDone.map((d) => (
                  <div
                    key={d.step}
                    className="border-t border-[var(--line)] pt-1.5 flex flex-wrap justify-between gap-2"
                  >
                    <span className="text-[var(--ink-2)] font-medium">
                      {d.step}. {d.criterion}
                    </span>
                    <span className="font-mono text-[var(--teal)]">{d.verificationMechanism}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />
              Delivery Risk Register (10 Risks · §29)
            </h3>
            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">ID</th>
                    <th className="px-3.5 py-2.5 font-semibold">Risk</th>
                    <th className="px-3.5 py-2.5 font-semibold">Impact</th>
                    <th className="px-3.5 py-2.5 font-semibold">Mitigation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {plan.riskRegister.map((r) => (
                    <tr key={r.id} className="align-top">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-[var(--ink)]">{r.id}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-[var(--ink-2)]">{r.risk}</td>
                      <td className="px-3.5 py-2.5 text-[11px] text-[var(--muted)]">{r.impact}</td>
                      <td className="px-3.5 py-2.5 text-[11px] text-[var(--ink-2)]">
                        {r.mitigation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {plan.metricsFramework.map((mf) => (
              <div key={mf.category} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                <div className="font-display font-bold text-[var(--ink)]">
                  {mf.category} Metrics (§30)
                </div>
                <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-0.5">
                  {mf.trackedIndicators.map((ind) => (
                    <li key={ind}>{ind}</li>
                  ))}
                </ul>
                <div className="font-mono text-[10px] text-[var(--amber)] pt-1">
                  Rule: {mf.antiVanityRule}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
