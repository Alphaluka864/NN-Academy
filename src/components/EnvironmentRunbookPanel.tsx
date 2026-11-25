import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  Server,
  ShieldAlert,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getDocument19RunbookOverview } from '../engine/devEnvironmentRunbook';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  fetchEnvironmentRunbook,
  fetchLiveEnvironmentStatus,
  isEnvironmentForbiddenError,
  triggerEnvironmentPreflightVerification,
} from '../api/environment';
import { EnvironmentMilestoneStatus, EnvironmentPreflightReport } from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

type EnvironmentTab = 'milestones' | 'setup_worker' | 'troubleshooting_staging';

export interface EnvironmentRunbookPanelProps {
  initialTab?: EnvironmentTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

function milestoneTone(
  status: EnvironmentMilestoneStatus
): 'nominal' | 'warning' | 'error' {
  if (status === 'VERIFIED') return 'nominal';
  if (status === 'CONDITIONAL') return 'warning';
  return 'error';
}

export const EnvironmentRunbookPanel: React.FC<EnvironmentRunbookPanelProps> = ({
  initialTab = 'milestones',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<EnvironmentTab>(initialTab);
  const [preflightReport, setPreflightReport] = useState<EnvironmentPreflightReport | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';
  const isPrivileged =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');

  const localRunbook = useMemo(() => getDocument19RunbookOverview(), []);

  const runbookQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.environmentRunbook(),
      queryFn: () => fetchEnvironmentRunbook(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const statusQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.environmentStatus(sessionUser?.uid ?? null),
      queryFn: () => fetchLiveEnvironmentStatus(authFetch),
      enabled: isBrowserSignedIn && !simulatedState,
    },
    academyQueryClient
  );

  const verifyMutation = useMutation(
    {
      mutationFn: () => triggerEnvironmentPreflightVerification(authFetch),
      onSuccess: (report) => {
        setAccessDeniedMessage(null);
        setPreflightReport(report);
        void statusQuery.refetch();
      },
      onError: (err) => {
        if (isEnvironmentForbiddenError(err)) {
          setAccessDeniedMessage(
            'Running the audited 5-step environment preflight probe requires Instructor or Admin privileges (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const runbook = runbookQuery.data ?? localRunbook;
  const liveStatus = statusQuery.data ?? null;

  const badgeTone = liveStatus
    ? liveStatus.overallStatus === 'READY'
      ? 'nominal'
      : liveStatus.overallStatus === 'READY_WITH_LIMITS'
        ? 'warning'
        : 'error'
    : 'nominal';

  const badgeLabel = liveStatus
    ? `${liveStatus.overallStatus} · ${liveStatus.environmentName}`
    : `Runbook v${runbook.version} · Milestones A–F`;

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-label="Development environment setup, local infrastructure and first deployment runbook"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Server className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Development Environment Setup, Local Infrastructure &amp; Deployment Runbook
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Honest machine readiness, local PostgreSQL/Compose &amp; Redis/TLS configuration, isolated Python/PyTorch worker diagnostics, 6-case troubleshooting runbook, and staging/production verification checklists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge tone={badgeTone} label={badgeLabel} />
          {isBrowserSignedIn && (
            <button
              type="button"
              disabled={verifyMutation.isPending || !isPrivileged}
              onClick={() => verifyMutation.mutate()}
              title={
                isPrivileged
                  ? 'Run audited 5-step environment preflight via POST /api/v1/environment/verify'
                  : 'Requires Instructor or Admin role'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isPrivileged ? 'btn-pop' : 'btn-studio opacity-60 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              {verifyMutation.isPending ? 'Running Preflight...' : 'Verify Live Environment'}
            </button>
          )}
        </div>
      </div>

      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Probing Development Environment & Worker Runtime"
          message="Checking host Node.js/Python/Git/Docker binaries, PostgreSQL connectivity, Object Storage SHA-256 round-trip, and Simulation math invariants..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Live Environment Probe Unavailable"
          message="Unable to reach GET /api/v1/environment/status or POST /api/v1/environment/verify. Static setup specifications and troubleshooting runbooks remain inspectable."
        />
      )}
      {(simulatedState === 'restricted' || accessDeniedMessage) && (
        <StateNotice
          variant="empty"
          title="Audited Environment Preflight Restricted"
          message={
            accessDeniedMessage ||
            'Sign in with an Instructor or Admin account to execute audited environment verification probes via POST /api/v1/environment/verify.'
          }
        />
      )}

      {!simulatedState && verifyMutation.isError && !accessDeniedMessage && (
        <StateNotice
          variant="error"
          title="Environment Preflight Execution Failed"
          message="Failed to complete the 5-step environment verification workflow."
          actionLabel="Retry"
          onAction={() => verifyMutation.mutate()}
        />
      )}

      <div
        role="tablist"
        aria-label="Development environment runbook sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'milestones', label: 'Milestones A–F & Live Probes' },
            { id: 'setup_worker', label: 'First Session, Config & Worker Isolation' },
            { id: 'troubleshooting_staging', label: 'Troubleshooting & Staging/Prod Checklists' },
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
          {preflightReport && (
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--ink)]">
                  Audited 5-Step Environment Preflight Report ({preflightReport.totalDurationMs}ms)
                </span>
                <NonColorStatusBadge
                  tone={preflightReport.overallPassed ? 'nominal' : 'error'}
                  label={preflightReport.overallPassed ? 'PREFLIGHT PASSED' : 'PREFLIGHT FAILED'}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {preflightReport.steps.map((step) => (
                  <div key={step.id} className="studio-card p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{step.label}</span>
                      {step.passed ? (
                        <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-mono font-semibold whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--error)] font-mono font-semibold whitespace-nowrap shrink-0">
                          <XCircle className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--ink-2)]">{step.evidence}</div>
                    <div className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                      Duration: {step.durationMs}ms
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {liveStatus ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                <div className="studio-card-inset p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <Database className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    PostgreSQL Probe
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)]">
                    {liveStatus.databaseProbe.connected
                      ? `${liveStatus.databaseProbe.databaseName ?? 'postgres'} · ${liveStatus.databaseProbe.latencyMs ?? 0}ms`
                      : 'Unreachable'}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted)]">
                    {liveStatus.databaseProbe.serverVersion ?? 'Check SQL_* settings'}
                  </div>
                </div>

                <div className="studio-card-inset p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <Server className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    Queue / Redis Mode
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)]">
                    {liveStatus.redisConfig.modeSummary}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted)]">
                    Configured: {liveStatus.redisConfig.configured ? 'External REDIS_URL' : 'Local Bounded Queue'}
                  </div>
                </div>

                <div className="studio-card-inset p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <Cpu className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    Python Worker Capabilities
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)]">
                    {liveStatus.pythonWorkerProbe.pythonVersion ?? 'Unavailable'} · torch={String(liveStatus.pythonWorkerProbe.torchInstalled)}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted)]">
                    Driver: {liveStatus.pythonWorkerProbe.isolationDriver}
                  </div>
                </div>

                <div className="studio-card-inset p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <Terminal className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    Object Storage SHA-256
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)]">
                    Writable={String(liveStatus.objectStorageProbe.writable)} · Verified={String(liveStatus.objectStorageProbe.checksumVerified)}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted)]">
                    Cleanup verified: {String(liveStatus.objectStorageProbe.cleanupVerified)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {liveStatus.milestones.map((ms) => (
                  <div key={ms.id} className="studio-card-inset p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--ink)]">
                        Milestone {ms.id}: {ms.title}
                      </span>
                      <NonColorStatusBadge tone={milestoneTone(ms.status)} label={ms.status} />
                    </div>
                    <div className="space-y-1">
                      {ms.checks.map((chk) => (
                        <div key={chk.label} className="flex items-start justify-between gap-2 text-[11px]">
                          <span className="text-[var(--ink-2)]">{chk.label}</span>
                          <span
                            className={`font-mono font-semibold shrink-0 ${
                              chk.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                            }`}
                          >
                            {chk.passed ? 'OK' : 'LIMIT'}
                          </span>
                        </div>
                      ))}
                    </div>
                    {ms.limitationNote && (
                      <div className="border-t border-[var(--line)] pt-1.5 text-[11px] text-[var(--amber)] flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{ms.limitationNote}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <StateNotice
              variant="empty"
              title="Live Environment Telemetry Ready Upon Sign-In"
              message="Sign in to inspect live host binaries, PostgreSQL latency, Object Storage SHA-256 probes, Python/PyTorch host capabilities, and live Milestones A–F via GET /api/v1/environment/status."
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Machine Resource</th>
                    <th className="px-3.5 py-2.5 font-semibold">Recommended</th>
                    <th className="px-3.5 py-2.5 font-semibold">Minimum / Engineering Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {runbook.machineRequirements.map((req) => (
                    <tr key={req.resource} className="align-top">
                      <td className="px-3.5 py-2.5 font-semibold text-[var(--ink)]">{req.resource}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[var(--teal)]">{req.recommended}</td>
                      <td className="px-3.5 py-2.5 text-[11px] text-[var(--ink-2)]">{req.minimumNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Service / Subsystem</th>
                    <th className="px-3.5 py-2.5 font-semibold">Implemented Component</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {runbook.serviceResponsibilities.map((svc) => (
                    <tr key={svc.service} className="align-top">
                      <td className="px-3.5 py-2.5 space-y-0.5">
                        <div className="font-semibold text-[var(--ink)]">{svc.service}</div>
                        <div className="text-[11px] text-[var(--muted)]">{svc.responsibility}</div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[var(--teal)]">
                        {svc.implementedComponent}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'setup_worker' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2.5">
              <div className="font-display font-bold text-[var(--ink)]">
                First Working Session Setup Tasks (1–10)
              </div>
              <div className="divide-y divide-[var(--line)]">
                {runbook.firstSessionTasks.map((task) => (
                  <div key={task.taskNumber} className="py-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[var(--ink)]">
                        {task.taskNumber}. {task.title}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--muted)]">{task.academyMapping}</div>
                    </div>
                    <NonColorStatusBadge
                      tone={task.completedInRepo ? 'nominal' : 'warning'}
                      label={task.completedInRepo ? 'WIRED' : 'PENDING'}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="studio-card-inset p-4 space-y-2">
                <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                  Environment Configuration &amp; Security Controls (§5, §17)
                </div>
                <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                  {runbook.environmentConfigRules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>

              <div className="studio-card-inset p-4 space-y-2">
                <div className="font-display font-bold text-[var(--ink)]">
                  Minimum Security &amp; Sandbox Isolation Controls
                </div>
                <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                  {runbook.securityMinimumControls.map((ctrl) => (
                    <li key={ctrl}>{ctrl}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="studio-card-inset p-4 space-y-2">
            <div className="font-display font-bold text-[var(--ink)]">
              12-Point Environment Setup Acceptance Criteria (§20)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] text-[var(--ink-2)]">
              {runbook.finalAcceptanceCriteria.map((criterion) => (
                <div key={criterion} className="font-mono">
                  {criterion}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'troubleshooting_staging' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {runbook.troubleshootingRunbook.map((entry) => (
              <div key={entry.id} className="studio-card-inset p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--teal)]">{entry.id}</span>
                  <Wrench className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" aria-hidden="true" />
                </div>
                <div className="font-display font-bold text-[var(--ink)]">{entry.title}</div>
                <div className="text-[11px] text-[var(--error)]">
                  Symptoms: {entry.symptoms.join(' · ')}
                </div>
                <div className="bg-[var(--sheet)] border border-[var(--line)] rounded p-2 font-mono text-[10px] text-[var(--ink-2)] space-y-0.5">
                  {entry.diagnosticCommands.map((cmd) => (
                    <div key={cmd}>$ {cmd}</div>
                  ))}
                </div>
                <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-0.5">
                  {entry.verificationChecklist.map((chk) => (
                    <li key={chk}>{chk}</li>
                  ))}
                </ul>
                <div className="text-[10px] text-[var(--muted)] border-t border-[var(--line)] pt-1.5">
                  {entry.resolutionNote}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">
                First Staging Deployment Pipeline (§15)
              </div>
              <ol className="space-y-1 text-[11px] text-[var(--ink-2)] font-mono">
                {runbook.stagingDeploymentPipeline.map((stage) => (
                  <li key={stage}>{stage}</li>
                ))}
              </ol>
            </div>

            <div className="studio-card-inset p-4 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">
                Pre-Production Verification Checklist (§16)
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-[var(--ink-2)]">
                {runbook.productionReadinessChecklist.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
