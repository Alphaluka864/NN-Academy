import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  GitBranch,
  Layers,
  Play,
  Scale,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  evaluateFeatureProposal,
  getDocument20GovernanceOverview,
} from '../engine/productGovernance';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  evaluateFeatureProposalViaApi,
  fetchGovernanceOverview,
  fetchLiveProductGovernance,
  isGovernanceForbiddenError,
  verifyReleaseAcceptanceGates,
} from '../api/governance';
import {
  FeatureProposalEvaluationInput,
  FeatureProposalEvaluationReport,
  ReleaseApprovalVerificationReport,
  ReleaseChannelName,
  ReleaseGateStatus,
} from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

type GovernanceTab = 'release_gates' | 'debt_roadmap' | 'compatibility_rules';

export interface ProductGovernancePanelProps {
  initialTab?: GovernanceTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

function gateBadgeTone(status: ReleaseGateStatus): 'nominal' | 'warning' | 'error' {
  if (status === 'PASS') return 'nominal';
  if (status === 'CONDITIONAL') return 'warning';
  return 'error';
}

const DEFAULT_FEATURE_PROPOSAL: FeatureProposalEvaluationInput = {
  title: 'Multi-seed Ablation Confidence Interval Comparator',
  category: 'Research',
  priority: 'P1',
  hasObservableUserProblem: true,
  hasSupportingEvidence: true,
  duplicatesExistingCapability: false,
  complexityProportional: true,
  securityControllable: true,
  mathematicallyOrEmpiricallyVerifiable: true,
  supportsCoreLifecycle: true,
  rollbackPlanDefined: true,
  estimatedMaintenanceCost: 'low',
};

export const ProductGovernancePanel: React.FC<ProductGovernancePanelProps> = ({
  initialTab = 'release_gates',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<GovernanceTab>(initialTab);
  const [targetChannel, setTargetChannel] = useState<ReleaseChannelName>('Beta');
  const [releaseReport, setReleaseReport] = useState<ReleaseApprovalVerificationReport | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const [proposalInput, setProposalInput] = useState<FeatureProposalEvaluationInput>(
    DEFAULT_FEATURE_PROPOSAL
  );
  const [proposalResult, setProposalResult] = useState<FeatureProposalEvaluationReport | null>(null);

  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';
  const isPrivileged =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');

  const localOverview = useMemo(() => getDocument20GovernanceOverview(), []);

  const overviewQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.governanceOverview(),
      queryFn: () => fetchGovernanceOverview(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const statusQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.governanceStatus(sessionUser?.uid ?? null),
      queryFn: () => fetchLiveProductGovernance(authFetch),
      enabled: isBrowserSignedIn && !simulatedState,
    },
    academyQueryClient
  );

  const releaseMutation = useMutation(
    {
      mutationFn: () => verifyReleaseAcceptanceGates(authFetch, targetChannel),
      onSuccess: (verification) => {
        setAccessDeniedMessage(null);
        setReleaseReport(verification);
        void statusQuery.refetch();
      },
      onError: (err) => {
        if (isGovernanceForbiddenError(err)) {
          setAccessDeniedMessage(
            'Executing audited release approval gate verification requires Instructor or Admin privileges (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const featureMutation = useMutation(
    {
      mutationFn: (input: FeatureProposalEvaluationInput) =>
        isBrowserSignedIn
          ? evaluateFeatureProposalViaApi(authFetch, input)
          : Promise.resolve(evaluateFeatureProposal(input)),
      onSuccess: (evaluation) => {
        setProposalResult(evaluation);
      },
    },
    academyQueryClient
  );

  const overview = overviewQuery.data ?? localOverview;
  const liveStatus = statusQuery.data ?? null;
  const activeProposalResult = proposalResult ?? evaluateFeatureProposal(proposalInput);

  const headerTone = liveStatus
    ? liveStatus.overallReleasePosture === 'RELEASE_READY'
      ? 'nominal'
      : liveStatus.overallReleasePosture === 'CONDITIONAL_MVP'
        ? 'warning'
        : 'error'
    : 'nominal';

  const headerLabel = liveStatus
    ? `v${liveStatus.currentSemver} · ${liveStatus.activeChannel} · ${liveStatus.gatesPassedCount}/${liveStatus.gatesTotalCount} Gates`
    : `SemVer v${overview.currentSemver} · 10 Release Gates`;

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-label="Release management, product governance and long-term evolution strategy"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Scale className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Release Management, Product Governance &amp; Long-Term Evolution Strategy
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Semantic versioning, 10 mandatory release acceptance gates, measured architecture evolution triggers, Impact x Likelihood x Urgency debt scoring, compatibility safeguards, and evidence-driven roadmap gating.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge tone={headerTone} label={headerLabel} />
          {isBrowserSignedIn && (
            <>
              <select
                aria-label="Target release channel"
                value={targetChannel}
                onChange={(e) => setTargetChannel(e.target.value as ReleaseChannelName)}
                className="studio-input px-2.5 py-1.5 text-xs font-mono"
              >
                <option value="Development">Development</option>
                <option value="Alpha">Alpha</option>
                <option value="Beta">Beta</option>
                <option value="Stable">Stable</option>
              </select>
              <button
                type="button"
                disabled={releaseMutation.isPending || !isPrivileged}
                onClick={() => releaseMutation.mutate()}
                title={
                  isPrivileged
                    ? 'Verify release gates via POST /api/v1/governance/release-verify'
                    : 'Requires Instructor or Admin role'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  isPrivileged ? 'btn-pop' : 'btn-studio opacity-60 cursor-not-allowed'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                {releaseMutation.isPending ? 'Verifying Gates...' : 'Verify Release Gates'}
              </button>
            </>
          )}
        </div>
      </div>

      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Evaluating Release Acceptance Gates & Architecture Triggers"
          message="Checking functional, mathematical, API, security, isolation, data integrity, reliability, performance, accessibility, and operations readiness..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Live Product Governance Probe Unavailable"
          message="Unable to reach GET /api/v1/governance/status or POST /api/v1/governance/release-verify. Static Document 20 governance policies remain inspectable."
        />
      )}
      {(simulatedState === 'restricted' || accessDeniedMessage) && (
        <StateNotice
          variant="empty"
          title="Audited Release Gate Approval Restricted"
          message={
            accessDeniedMessage ||
            'Sign in with an Instructor or Admin account to execute audited release approval verification via POST /api/v1/governance/release-verify.'
          }
        />
      )}

      {!simulatedState && releaseMutation.isError && !accessDeniedMessage && (
        <StateNotice
          variant="error"
          title="Release Gate Verification Failed"
          message="Failed to execute audited release acceptance verification."
          actionLabel="Retry"
          onAction={() => releaseMutation.mutate()}
        />
      )}

      <div
        role="tablist"
        aria-label="Product governance and release strategy sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'release_gates', label: 'Release Gates, Triggers & Metrics' },
            { id: 'debt_roadmap', label: 'Technical Debt, Feature Gate & Stages' },
            { id: 'compatibility_rules', label: 'Principles, Compatibility & 12 Rules' },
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

      {activeTab === 'release_gates' && (
        <div className="space-y-4 text-xs">
          {releaseReport && (
            <div className="studio-card-inset p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--ink)]">
                  Audited Release Approval Check ({releaseReport.semverCandidate} · Channel: {releaseReport.targetChannel})
                </span>
                <NonColorStatusBadge
                  tone={releaseReport.approved ? 'nominal' : 'error'}
                  label={releaseReport.approved ? 'CHANNEL APPROVED' : 'PROMOTION BLOCKED'}
                />
              </div>
              {releaseReport.blockingReasons.length > 0 && (
                <ul className="list-disc list-inside text-[11px] text-[var(--error)] space-y-0.5">
                  {releaseReport.blockingReasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {liveStatus ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Active Channel</div>
                  <div className="font-mono font-bold text-[var(--ink)]">{liveStatus.activeChannel}</div>
                </div>
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Schema Tables</div>
                  <div className="font-mono font-bold text-[var(--teal)] tabular-nums">
                    {liveStatus.measuredDbMetrics.schemaTablesCount}
                  </div>
                </div>
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Lesson Progress Rows</div>
                  <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    {liveStatus.measuredDbMetrics.lessonCompletionsCount}
                  </div>
                </div>
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Competency Assessments</div>
                  <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    {liveStatus.measuredDbMetrics.competencyAssessmentsCount}
                  </div>
                </div>
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Execution Jobs</div>
                  <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    {liveStatus.measuredDbMetrics.executionJobsCount}
                  </div>
                </div>
                <div className="studio-card-inset p-3 space-y-0.5">
                  <div className="text-[10px] text-[var(--muted)]">Experiment Runs</div>
                  <div className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    {liveStatus.measuredDbMetrics.experimentRunsCount}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {liveStatus.acceptanceGates.map((gate) => (
                  <div key={gate.id} className="studio-card-inset p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--ink)]">
                        {gate.gate}
                      </span>
                      <NonColorStatusBadge tone={gateBadgeTone(gate.status)} label={gate.status} />
                    </div>
                    <div className="font-mono text-[11px] text-[var(--ink-2)]">
                      {gate.measuredEvidence}
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">
                      {gate.waivableForCritical ? 'Risk-based review possible' : 'Mandatory release gate (non-waivable for critical failure)'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <StateNotice
              variant="empty"
              title="Live Release Gate & DB Telemetry Available on Sign-In"
              message="Sign in to inspect real-time PostgreSQL learning/research counts, active release channel posture, and all 10 Release Acceptance Gates via GET /api/v1/governance/status."
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2.5">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Evidence-Based Architecture Change Triggers (§6.2)
              </div>
              <div className="space-y-2">
                {(liveStatus?.evolutionTriggers ?? overview.architectureTriggers).map((trg) => (
                  <div key={trg.id} className="border-t border-[var(--line)] pt-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{trg.proposedChange}</span>
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          trg.currentTriggerMet ? 'text-[var(--amber)]' : 'text-[var(--emerald)]'
                        }`}
                      >
                        {trg.currentTriggerMet ? 'TRIGGER_MET' : 'HOLD_MONOLITH'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">Requires: {trg.evidenceRequired}</div>
                    <div className="font-mono text-[10px] text-[var(--teal)]">{trg.measuredObservation}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2.5">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Release Channels (§4.1) &amp; 12-Step Lifecycle (§4.3)
              </div>
              <div className="divide-y divide-[var(--line)]">
                {overview.releaseChannels.map((ch) => (
                  <div key={ch.channel} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[var(--ink)]">{ch.channel} ({ch.stability})</span>
                    <span className="font-mono text-[var(--teal)]">{ch.envMapping}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--line)] pt-2 grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[10px] text-[var(--ink-2)]">
                {overview.releaseLifecycle12Steps.map((step) => (
                  <div key={step}>{step}</div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'debt_roadmap' && (
        <div className="space-y-4 text-xs">
          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Debt ID &amp; Category</th>
                  <th className="px-3.5 py-2.5 font-semibold">Description &amp; Component</th>
                  <th className="px-3.5 py-2.5 font-semibold">Priority (I × L × U)</th>
                  <th className="px-3.5 py-2.5 font-semibold">Remediation &amp; Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {overview.technicalDebtRegister.map((debt) => (
                  <tr key={debt.debtId} className="align-top">
                    <td className="px-3.5 py-3 space-y-1">
                      <div className="font-mono font-bold text-[var(--ink)]">{debt.debtId}</div>
                      <NonColorStatusBadge
                        tone={debt.status === 'MITIGATED_BY_GUARD' ? 'nominal' : 'warning'}
                        label={debt.category}
                      />
                    </td>
                    <td className="px-3.5 py-3 space-y-0.5 max-w-sm">
                      <div className="text-[var(--ink)] font-medium">{debt.description}</div>
                      <div className="font-mono text-[10px] text-[var(--teal)]">{debt.affectedComponent}</div>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <div className="font-bold text-[var(--ink)]">Score {debt.priorityScore}</div>
                      <div className="text-[10px] text-[var(--muted)]">
                        I={debt.impactScore} · L={debt.likelihoodScore} · U={debt.urgencyScore}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 space-y-0.5 max-w-sm">
                      <div className="text-[11px] text-[var(--ink-2)]">{debt.remediationProposal}</div>
                      <div className="font-mono text-[10px] text-[var(--muted)]">
                        {debt.owner} · {debt.targetMilestone}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-3">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Feature Proposal Evaluation Gate (§9.2–§9.3)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <label className="space-y-1">
                  <span className="text-[var(--muted)] block">Proposal Title</span>
                  <input
                    type="text"
                    value={proposalInput.title}
                    onChange={(e) => setProposalInput((p) => ({ ...p, title: e.target.value }))}
                    className="studio-input w-full px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--muted)] block">Category &amp; Priority</span>
                  <div className="flex gap-1.5">
                    <select
                      value={proposalInput.category}
                      onChange={(e) =>
                        setProposalInput((p) => ({
                          ...p,
                          category: e.target.value as FeatureProposalEvaluationInput['category'],
                        }))
                      }
                      className="studio-input flex-1 px-2 py-1.5 text-xs"
                    >
                      <option value="Product">Product</option>
                      <option value="Architecture">Architecture</option>
                      <option value="Security">Security</option>
                      <option value="Research">Research</option>
                      <option value="Operations">Operations</option>
                    </select>
                    <select
                      value={proposalInput.priority}
                      onChange={(e) =>
                        setProposalInput((p) => ({
                          ...p,
                          priority: e.target.value as FeatureProposalEvaluationInput['priority'],
                        }))
                      }
                      className="studio-input px-2 py-1.5 text-xs font-mono"
                    >
                      <option value="P0">P0</option>
                      <option value="P1">P1</option>
                      <option value="P2">P2</option>
                      <option value="P3">P3</option>
                    </select>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                {(
                  [
                    ['hasObservableUserProblem', 'Observable user problem'],
                    ['hasSupportingEvidence', 'Supporting empirical evidence'],
                    ['complexityProportional', 'Complexity proportional'],
                    ['securityControllable', 'Security implications controllable'],
                    ['mathematicallyOrEmpiricallyVerifiable', 'Correctness verifiable'],
                    ['supportsCoreLifecycle', 'Supports core lifecycle'],
                    ['rollbackPlanDefined', 'Rollback plan defined'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 text-[var(--ink-2)]">
                    <input
                      type="checkbox"
                      checked={proposalInput[field]}
                      onChange={(e) =>
                        setProposalInput((p) => ({ ...p, [field]: e.target.checked }))
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
                <label className="flex items-center gap-2 text-[var(--error)]">
                  <input
                    type="checkbox"
                    checked={proposalInput.duplicatesExistingCapability}
                    onChange={(e) =>
                      setProposalInput((p) => ({
                        ...p,
                        duplicatesExistingCapability: e.target.checked,
                      }))
                    }
                  />
                  <span>Duplicates existing feature</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                <button
                  type="button"
                  onClick={() => featureMutation.mutate(proposalInput)}
                  className="btn-studio px-3 py-1.5 text-xs font-semibold"
                >
                  Score Proposal
                </button>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    Score: {activeProposalResult.scoreOutOf9}/9
                  </span>
                  <NonColorStatusBadge
                    tone={
                      activeProposalResult.decision === 'APPROVED_FOR_BACKLOG'
                        ? 'nominal'
                        : activeProposalResult.decision === 'REDESIGN_REQUIRED'
                          ? 'warning'
                          : 'error'
                    }
                    label={activeProposalResult.decision}
                  />
                </div>
              </div>
              <div className="text-[11px] text-[var(--ink-2)]">
                {activeProposalResult.recommendation}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2.5">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Architecture Maturity Stages 1–5 (§6.1) &amp; Phases A–E (§17)
              </div>
              <div className="space-y-2">
                {overview.architectureMaturityStages.map((st) => (
                  <div key={st.stage} className="border-t border-[var(--line)] pt-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">
                        Stage {st.stage}: {st.name}
                      </span>
                      <NonColorStatusBadge
                        tone={st.currentAcademyStatus === 'ACTIVE_MVP' ? 'nominal' : 'warning'}
                        label={st.currentAcademyStatus}
                      />
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">{st.goal}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'compatibility_rules' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {overview.principles.map((p) => (
              <div key={p.id} className="studio-card-inset p-3.5 space-y-1">
                <div className="font-mono font-bold text-[var(--teal)]">{p.id}</div>
                <div className="font-display font-bold text-[var(--ink)]">{p.title}</div>
                <p className="text-[11px] text-[var(--ink-2)]">{p.rule}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">
                API, Schema, Model &amp; Curriculum Compatibility (§7)
              </div>
              <div className="space-y-2">
                {overview.compatibilityRules.map((rule) => (
                  <div key={rule.area} className="border-t border-[var(--line)] pt-2 space-y-0.5">
                    <div className="font-semibold text-[var(--ink)]">{rule.area}</div>
                    <div className="text-[11px] text-[var(--ink-2)]">{rule.ruleSummary}</div>
                    <div className="font-mono text-[10px] text-[var(--teal)]">
                      Artifacts: {rule.requiredArtifacts.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />
                Incident Severities (§5.3) &amp; Review Cadence (§15)
              </div>
              <div className="space-y-1.5">
                {overview.incidentSeverities.map((inc) => (
                  <div key={inc.severity} className="flex items-start justify-between gap-2 border-t border-[var(--line)] pt-1.5">
                    <span className="font-mono font-bold text-[var(--ink)] shrink-0">{inc.severity}</span>
                    <span className="text-[11px] text-[var(--ink-2)] text-right">{inc.description}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--line)] pt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                {overview.reviewCadence.map((rc) => (
                  <div key={rc.review} className="font-mono text-[10px] text-[var(--muted)]">
                    {rc.review}: {rc.frequency}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="studio-card-inset p-4 space-y-2">
            <div className="font-display font-bold text-[var(--ink)]">
              12 Mandatory Final Governance Rules (§18)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 font-mono text-[11px] text-[var(--ink-2)]">
              {overview.finalGovernanceRules12.map((rule) => (
                <div key={rule} className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--emerald)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{rule}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-[var(--line)] pt-2 text-[11px] font-medium text-[var(--ink)] flex items-start gap-1.5">
              <XCircle className="w-3.5 h-3.5 text-[var(--teal)] shrink-0 mt-0.5 hidden" aria-hidden="true" />
              <span>{overview.finalPrincipleStatement}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
