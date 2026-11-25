import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Play,
  Server,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  fetchOperationsArchitecture,
  fetchOperationsTelemetry,
  isOperationsForbiddenError,
  runOperationsSmokeCheck,
} from '../api/operations';
import { OperationsSmokeCheckReport } from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

type OpsTab = 'telemetry' | 'environments' | 'recovery_runbooks';

export interface OperationsReliabilityPanelProps {
  initialTab?: OpsTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

export const OperationsReliabilityPanel: React.FC<OperationsReliabilityPanelProps> = ({
  initialTab = 'telemetry',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<OpsTab>(initialTab);
  const [smokeResult, setSmokeResult] = useState<OperationsSmokeCheckReport | null>(null);
  const [accessErrorMessage, setAccessErrorMessage] = useState<string | null>(null);

  const isPrivileged =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');
  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';

  const architectureQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.operationsArchitecture(),
      queryFn: () => fetchOperationsArchitecture(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const telemetryQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.operationsTelemetry(firebaseUser?.uid ?? null),
      queryFn: () => fetchOperationsTelemetry(authFetch),
      enabled: isBrowserSignedIn && isPrivileged && !simulatedState,
    },
    academyQueryClient
  );

  const smokeMutation = useMutation(
    {
      mutationFn: () => runOperationsSmokeCheck(authFetch),
      onSuccess: (report) => {
        setAccessErrorMessage(null);
        setSmokeResult(report);
        void academyQueryClient.invalidateQueries({
          queryKey: ACADEMY_QUERY_KEYS.operationsTelemetry(firebaseUser?.uid ?? null),
        });
      },
      onError: (err) => {
        if (isOperationsForbiddenError(err)) {
          setAccessErrorMessage(
            'Live telemetry and audited smoke verification require Instructor or Admin privileges (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const architecture = architectureQuery.data;
  const telemetry = telemetryQuery.data;

  const readinessTone =
    telemetry?.readinessStatus === 'READY'
      ? 'nominal'
      : telemetry?.readinessStatus === 'DEGRADED_OPTIONAL'
        ? 'warning'
        : telemetry?.readinessStatus === 'NOT_READY'
          ? 'error'
          : 'nominal';

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-label="Infrastructure, monitoring and reliability console"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Server className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Infrastructure, Monitoring &amp; Reliability Operations
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Multi-environment separation, live PostgreSQL and object-storage dependency probes, bounded execution worker capacity, SLO error budgets, alert thresholds, and tested recovery runbooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge
            tone={readinessTone}
            label={
              telemetry
                ? `Readiness: ${telemetry.readinessStatus}`
                : architecture
                  ? 'Architecture Spec Loaded'
                  : 'Operations Standby'
            }
          />
          {isBrowserSignedIn && (
            <button
              type="button"
              disabled={smokeMutation.isPending || !isPrivileged}
              onClick={() => smokeMutation.mutate()}
              title={
                isPrivileged
                  ? 'Execute post-deployment smoke suite against live DB, object store, simulation engine, and isolated worker'
                  : 'Requires Instructor or Admin role'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isPrivileged ? 'btn-pop' : 'btn-studio opacity-60 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              {smokeMutation.isPending ? 'Running Smoke Suite...' : 'Run Smoke Verification'}
            </button>
          )}
        </div>
      </div>

      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Probing Live Service Dependencies & Telemetry"
          message="Checking /health/ready, PostgreSQL SELECT 1, Object Storage write probe, and worker queue depth..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Operations Telemetry Probe Unreachable"
          message="Failed to query /api/v1/operations/telemetry. Runbook and environment specifications remain inspectable."
        />
      )}
      {(simulatedState === 'restricted' || accessErrorMessage) && (
        <StateNotice
          variant="empty"
          title="Restricted Operational Controls"
          message={
            accessErrorMessage ||
            'Sign in with an Instructor or Admin account to inspect live telemetry (/api/v1/operations/telemetry) and run post-deployment smoke checks.'
          }
        />
      )}

      {!simulatedState && telemetryQuery.isLoading && isPrivileged && (
        <StateNotice
          variant="loading"
          title="Loading Live Operations Telemetry"
          message="Evaluating dependency latency, SLO error budgets, and worker resource accounting..."
        />
      )}
      {!simulatedState && telemetryQuery.isError && (
        <StateNotice
          variant="error"
          title="Live Telemetry Error"
          message="Unable to load /api/v1/operations/telemetry."
          actionLabel="Retry"
          onAction={() => void telemetryQuery.refetch()}
        />
      )}

      <div
        role="tablist"
        aria-label="Operations console sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'telemetry', label: 'Health, SLIs & Alerts' },
            { id: 'environments', label: 'Environments & Scaling Stages' },
            { id: 'recovery_runbooks', label: 'Backups, Alert Rules & Runbooks' },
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

      {activeTab === 'telemetry' && (
        <div className="space-y-4">
          {telemetry ? (
            <>
              <div className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
                <div className="flex flex-wrap items-center gap-3 text-[var(--ink)]">
                  <span>
                    Liveness: <strong>{telemetry.livenessStatus}</strong>
                  </span>
                  <span>
                    Env: <strong>{telemetry.environmentReport.environment}</strong>
                  </span>
                  <span>
                    Uptime: <strong>{telemetry.uptimeSeconds}s</strong>
                  </span>
                  <span>
                    Buffered Redacted Logs: <strong>{telemetry.recentStructuredLogsCount}</strong>
                  </span>
                </div>
                <div className="text-[var(--teal)]">
                  HTTP Latency p50 {telemetry.latencyPercentilesMs.p50}ms · p95{' '}
                  {telemetry.latencyPercentilesMs.p95}ms · p99 {telemetry.latencyPercentilesMs.p99}ms
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-display text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                  Live Dependency Health (/health/ready)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {telemetry.dependencies.map((dep) => (
                    <div key={dep.id} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-[var(--ink)]">{dep.name}</span>
                        <NonColorStatusBadge
                          tone={
                            dep.status === 'HEALTHY'
                              ? 'nominal'
                              : dep.status === 'DEGRADED'
                                ? 'warning'
                                : 'error'
                          }
                          label={dep.status}
                        />
                      </div>
                      <div className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                        {dep.critical ? 'Critical dependency' : 'Optional / graceful degradation'}
                        {dep.latencyMs !== null ? ` · ${dep.latencyMs}ms` : ''}
                      </div>
                      <p className="text-[11px] text-[var(--ink-2)] leading-relaxed">{dep.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h3 className="font-display text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    Service-Level Objectives &amp; Error Budgets (§15)
                  </h3>
                  <div className="space-y-2">
                    {telemetry.slos.map((slo) => (
                      <div key={slo.id} className="studio-card-inset p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--ink)]">{slo.name}</span>
                          <NonColorStatusBadge
                            tone={
                              slo.status === 'HEALTHY'
                                ? 'nominal'
                                : slo.status === 'DEGRADED'
                                  ? 'warning'
                                  : 'error'
                            }
                            label={`${slo.currentPct}% (Target ${slo.targetPct}%)`}
                          />
                        </div>
                        <div className="font-mono text-[11px] text-[var(--teal)] tabular-nums">
                          Error budget remaining: {slo.errorBudgetRemainingPct}%
                        </div>
                        <p className="text-[11px] text-[var(--muted)]">{slo.definition}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-display text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />
                    Active Operational Alerts ({telemetry.activeAlerts.length})
                  </h3>
                  {telemetry.activeAlerts.length === 0 ? (
                    <StateNotice
                      variant="empty"
                      title="Zero Active Operational Alerts"
                      message="All monitored infrastructure thresholds are within nominal limits."
                    />
                  ) : (
                    <div className="space-y-2">
                      {telemetry.activeAlerts.map((alert) => (
                        <div key={alert.ruleId} className="studio-card-inset p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[var(--ink)]">
                              {alert.ruleId} · {alert.component}
                            </span>
                            <NonColorStatusBadge
                              tone={alert.severity === 'CRITICAL' ? 'error' : 'warning'}
                              label={alert.severity}
                            />
                          </div>
                          <div className="font-mono text-[11px] text-[var(--ink-2)]">
                            {alert.metricValue}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {alert.suggestedInvestigation} ({alert.runbookPath})
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="font-display font-bold text-[var(--ink)]">
                      Resource &amp; Cost Drivers (§18)
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      {telemetry.resourceAccounting.costDrivers.map((drv) => (
                        <div
                          key={drv.category}
                          className="border-t border-[var(--line)] pt-1.5 flex flex-wrap justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-[var(--ink-2)]">{drv.category}</div>
                            <div className="text-[var(--muted)]">{drv.quotaControl}</div>
                          </div>
                          <div className="font-mono text-[var(--teal)] tabular-nums text-right">
                            {drv.currentUsage}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <StateNotice
              variant="empty"
              title="Live Telemetry Requires Instructor or Admin Role"
              message="Public environments, recovery checklists, alert rules, and runbooks are viewable across the remaining tabs. Sign in with an Instructor or Admin account to view live /api/v1/operations/telemetry probes."
            />
          )}

          {smokeResult && (
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-bold text-[var(--ink)]">
                  Post-Deployment Smoke Verification Report ({smokeResult.totalDurationMs}ms)
                </div>
                <NonColorStatusBadge
                  tone={smokeResult.overallPassed ? 'nominal' : 'error'}
                  label={smokeResult.overallPassed ? 'SMOKE SUITE PASSED' : 'SMOKE FAILURE'}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {smokeResult.steps.map((step) => (
                  <div key={step.id} className="studio-card p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{step.label}</span>
                      {step.passed ? (
                        <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-mono font-semibold whitespace-nowrap shrink-0">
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
        </div>
      )}

      {activeTab === 'environments' && (
        <div className="space-y-4">
          {architecture ? (
            <>
              <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Environment</th>
                      <th className="px-3.5 py-2.5 font-semibold">Purpose &amp; Database Mode</th>
                      <th className="px-3.5 py-2.5 font-semibold">Worker Isolation &amp; Secret Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {architecture.environments.map((env) => (
                      <tr key={env.name} className="align-top">
                        <td className="px-3.5 py-3 font-mono font-bold text-[var(--ink)]">
                          {env.name}
                        </td>
                        <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                          <div>{env.purpose}</div>
                          <div className="text-[var(--muted)]">
                            <strong>DB:</strong> {env.databaseMode}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                          <div>
                            <strong>Isolation:</strong> {env.workerIsolation}
                          </div>
                          <div className="text-[var(--muted)]">
                            <strong>Secrets:</strong> {env.secretSource}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {architecture.scalingStages.map((stage) => (
                  <div key={stage.stage} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                    <div className="font-display font-bold text-[var(--ink)]">{stage.stage}</div>
                    <p className="text-[11px] text-[var(--ink-2)]">{stage.topology}</p>
                    <p className="text-[11px] text-[var(--teal)] font-mono">
                      Advance trigger: {stage.triggerToAdvance}
                    </p>
                  </div>
                ))}
              </div>

              {telemetry && (
                <div className="studio-card-inset p-3.5 space-y-2 text-xs">
                  <div className="font-display font-bold text-[var(--ink)]">
                    Redacted Startup Configuration Checks (§7.3)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                    {telemetry.environmentReport.checks.map((chk) => (
                      <div
                        key={chk.key}
                        className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-1.5"
                      >
                        <span className="text-[var(--ink-2)]">{chk.key}</span>
                        <span
                          className={
                            chk.configured ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                          }
                        >
                          {chk.safePreview}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <StateNotice
              variant="loading"
              title="Loading Environment Architecture"
              message="Fetching /api/v1/operations/architecture..."
            />
          )}
        </div>
      )}

      {activeTab === 'recovery_runbooks' && (
        <div className="space-y-4">
          {architecture ? (
            <>
              <div className="studio-card-inset p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-bold text-[var(--ink)]">
                    Backup, Disaster Recovery &amp; RPO / RTO Objectives (§16)
                  </span>
                  <span className="font-mono text-[11px] text-[var(--teal)]">
                    {architecture.recoveryObjectives.rpoTarget} · {architecture.recoveryObjectives.rtoTarget}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px]">
                  <div className="space-y-1">
                    <div className="font-semibold text-[var(--ink)]">Backup Scope</div>
                    <ul className="list-disc list-inside text-[var(--ink-2)] space-y-1">
                      {architecture.recoveryObjectives.backupScope.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-[var(--ink)]">Tested Restoration Checklist</div>
                    <ul className="space-y-1 text-[var(--ink-2)] font-mono">
                      {architecture.recoveryObjectives.restorationChecklist.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Alert Rule</th>
                      <th className="px-3.5 py-2.5 font-semibold">Severity</th>
                      <th className="px-3.5 py-2.5 font-semibold">Condition &amp; Threshold</th>
                      <th className="px-3.5 py-2.5 font-semibold">Runbook &amp; Investigation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {architecture.alertRules.map((rule) => (
                      <tr key={rule.id} className="align-top">
                        <td className="px-3.5 py-3">
                          <div className="font-mono font-bold text-[var(--ink)]">{rule.id}</div>
                          <div className="text-[11px] text-[var(--muted)]">{rule.component}</div>
                        </td>
                        <td className="px-3.5 py-3">
                          <NonColorStatusBadge
                            tone={rule.severity === 'CRITICAL' ? 'error' : 'warning'}
                            label={rule.severity}
                          />
                        </td>
                        <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                          <div>{rule.condition}</div>
                          <div className="font-mono text-[var(--muted)]">{rule.thresholdSummary}</div>
                        </td>
                        <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                          <div className="font-mono text-[var(--teal)]">{rule.runbookPath}</div>
                          <div className="text-[var(--muted)]">{rule.suggestedInvestigation}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {architecture.runbooks.map((rb) => (
                  <div key={rb.id} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--ink)]">{rb.title}</span>
                      <span className="font-mono text-[11px] text-[var(--teal)]">{rb.path}</span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      <strong>Trigger:</strong> {rb.trigger}
                    </div>
                    <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-0.5">
                      {rb.stepsSummary.map((st) => (
                        <li key={st}>{st}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                <div className="font-display font-bold text-[var(--ink)]">
                  Documented Reliability Limitations (§24.19)
                </div>
                <ul className="list-disc list-inside text-[11px] text-[var(--muted)] space-y-1">
                  {architecture.reliabilityLimitations.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <StateNotice
              variant="loading"
              title="Loading Runbooks & Recovery Policy"
              message="Fetching /api/v1/operations/architecture..."
            />
          )}
        </div>
      )}
    </section>
  );
};
