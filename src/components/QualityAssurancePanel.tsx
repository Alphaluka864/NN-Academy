import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  getQualityStrategyOverview,
  runIndependentMathVerificationSuite,
} from '../engine/qualityAssurance';
import { useAuth } from '../contexts/AuthContext';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  AuditedQualityVerificationResult,
  fetchQualityStrategy,
  fetchReleaseReadiness,
  isQualityForbiddenError,
  runQualityVerificationGate,
} from '../api/quality';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';

type QualityTab = 'readiness' | 'traceability' | 'risks_rollback';

export interface QualityAssurancePanelProps {
  /** Optional explicit test overrides for deterministic SSR / state verification */
  initialTab?: QualityTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

export const QualityAssurancePanel: React.FC<QualityAssurancePanelProps> = ({
  initialTab = 'readiness',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<QualityTab>(initialTab);
  const [mathRunCounter, setMathRunCounter] = useState(0);
  const [verifiedSnapshot, setVerifiedSnapshot] =
    useState<AuditedQualityVerificationResult | null>(null);
  const [gateDeniedMessage, setGateDeniedMessage] = useState<string | null>(null);

  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';

  // Local deterministic overview & live math suite (always accurate even offline/SSR)
  const localStrategy = useMemo(() => getQualityStrategyOverview(), []);
  const localMathChecks = useMemo(() => {
    void mathRunCounter;
    return runIndependentMathVerificationSuite();
  }, [mathRunCounter]);

  const strategyQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.qualityStrategy(),
      queryFn: () => fetchQualityStrategy(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const readinessQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.qualityReadiness(firebaseUser?.uid ?? null),
      queryFn: () => fetchReleaseReadiness(authFetch),
      enabled: isBrowserSignedIn && !simulatedState,
    },
    academyQueryClient
  );

  const verifyMutation = useMutation(
    {
      mutationFn: () => runQualityVerificationGate(authFetch),
      onSuccess: (result) => {
        setGateDeniedMessage(null);
        setVerifiedSnapshot(result);
        void academyQueryClient.invalidateQueries({
          queryKey: ACADEMY_QUERY_KEYS.qualityReadiness(firebaseUser?.uid ?? null),
        });
      },
      onError: (err) => {
        if (isQualityForbiddenError(err)) {
          setGateDeniedMessage(
            'Audited release gate execution requires Instructor or Admin role (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const strategy = strategyQuery.data ?? localStrategy;
  const activeReadiness = verifiedSnapshot?.readiness ?? readinessQuery.data ?? null;
  const activeMathChecks = activeReadiness?.mathVerification ?? localMathChecks;
  const allLocalMathPassed = activeMathChecks.every((c) => c.passed);

  const canRunServerGate =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');

  return (
    <section className="studio-card p-5 space-y-4" aria-label="Quality assurance and release readiness">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Engineering Quality Assurance, Traceability &amp; Release Readiness
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Evaluates live mathematical reference checks, curriculum DAG integrity, worker isolation controls, and documented residual risks across the 6 Release Readiness pillars rather than claiming unverified accuracy scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge
            tone={
              activeReadiness
                ? activeReadiness.overallStatus === 'READY'
                  ? 'nominal'
                  : activeReadiness.overallStatus === 'CONDITIONAL'
                    ? 'warning'
                    : 'error'
                : allLocalMathPassed
                  ? 'nominal'
                  : 'error'
            }
            label={
              activeReadiness
                ? `Release Gate: ${activeReadiness.overallStatus}`
                : allLocalMathPassed
                  ? 'Math Reference Checks Passed'
                  : 'Math Reference Failure'
            }
          />
          <button
            type="button"
            onClick={() => setMathRunCounter((c) => c + 1)}
            className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Re-run Math Reference Suite
          </button>
          {isBrowserSignedIn && (
            <button
              type="button"
              disabled={verifyMutation.isPending || !canRunServerGate}
              onClick={() => verifyMutation.mutate()}
              title={
                canRunServerGate
                  ? 'Run server-side audited Release Readiness & RAG verification'
                  : 'Requires Instructor or Admin role'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                canRunServerGate
                  ? 'btn-pop'
                  : 'btn-studio opacity-60 cursor-not-allowed'
              }`}
            >
              {verifyMutation.isPending ? 'Verifying...' : 'Run Audited Release Gate'}
            </button>
          )}
        </div>
      </div>

      {/* Explicit UI states required by Document 15 §7.2 */}
      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Evaluating Quality Verification Gates"
          message="Running mathematical reference checks, curriculum governance validation, and backend diagnostics..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Quality Verification Probe Failed"
          message="Unable to reach /api/v1/quality/readiness. Local deterministic math checks remain inspectable below."
        />
      )}
      {(simulatedState === 'restricted' || gateDeniedMessage) && (
        <StateNotice
          variant="empty"
          title="Permission-Restricted Gate Execution"
          message={
            gateDeniedMessage ||
            'Sign in with an Instructor or Admin account to trigger audited server release verification runs (/api/v1/quality/verify).'
          }
        />
      )}
      {!simulatedState && readinessQuery.isLoading && isBrowserSignedIn && (
        <StateNotice
          variant="loading"
          title="Loading Live Server Release Readiness"
          message="Querying /api/v1/quality/readiness..."
        />
      )}
      {!simulatedState && readinessQuery.isError && (
        <StateNotice
          variant="error"
          title="Readiness Endpoint Unavailable"
          message="Failed to retrieve server readiness state; displaying verified local engine reference suite."
          actionLabel="Retry"
          onAction={() => void readinessQuery.refetch()}
        />
      )}

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Quality assurance views"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'readiness', label: 'Math Checks & 6-Pillar Readiness' },
            { id: 'traceability', label: 'Risk Matrix & Requirement Traceability' },
            { id: 'risks_rollback', label: 'Residual Risks, Defect Policy & Rollback' },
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

      {activeTab === 'readiness' && (
        <div className="space-y-4">
          {/* Independent Reference Math Suite */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-display font-bold text-[var(--ink)]">
                Independent Mathematical Reference &amp; Finite-Difference Verification (§10)
              </span>
              <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                {activeMathChecks.filter((c) => c.passed).length} / {activeMathChecks.length} checks verified
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeMathChecks.map((chk) => (
                <div key={chk.checkId} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-display font-bold text-[var(--ink)]">
                      {chk.checkId}: {chk.title}
                    </div>
                    {chk.passed ? (
                      <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-mono font-semibold whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[var(--error)] font-mono font-semibold whitespace-nowrap shrink-0">
                        <XCircle className="w-3.5 h-3.5" /> FAIL
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--teal)]">
                    Ref: {chk.referenceCalculation}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
                    Shape {chk.inputShape} → {chk.expectedShape} ({chk.dataType}) · Tol{' '}
                    {chk.numericalTolerance.toExponential(0)} · Observed diff{' '}
                    {chk.maxObservedDiff.toExponential(2)}
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">{chk.summary}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 6-Pillar Release Readiness */}
          {activeReadiness ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  Live 6-Pillar Release Readiness Evaluation (§23)
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  Evaluated: {activeReadiness.evaluatedAt} · Env: {activeReadiness.environment}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {activeReadiness.pillars.map((pillar) => (
                  <div key={pillar.pillar} className="studio-card-inset p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--ink)]">{pillar.title}</span>
                      <NonColorStatusBadge
                        tone={
                          pillar.status === 'READY'
                            ? 'nominal'
                            : pillar.status === 'CONDITIONAL'
                              ? 'warning'
                              : 'error'
                        }
                        label={pillar.status}
                      />
                    </div>
                    <ul className="space-y-1.5 text-[11px]">
                      {pillar.checks.map((item) => (
                        <li key={item.id} className="border-t border-[var(--line)] pt-1.5">
                          <div className="font-semibold text-[var(--ink-2)]">
                            {item.passed ? '✓' : '✕'} {item.label}
                          </div>
                          <div className="text-[var(--muted)] font-mono mt-0.5">{item.evidence}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {verifiedSnapshot && (
                <div className="studio-card-inset p-3 text-xs font-mono tabular-nums text-[var(--ink-2)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    RAG Benchmark (k={verifiedSnapshot.aiRetrievalBenchmark.k},{' '}
                    {verifiedSnapshot.aiRetrievalBenchmark.caseCount} cases): Precision{' '}
                    {verifiedSnapshot.aiRetrievalBenchmark.precisionAtK} · Recall{' '}
                    {verifiedSnapshot.aiRetrievalBenchmark.recallAtK} · MRR{' '}
                    {verifiedSnapshot.aiRetrievalBenchmark.mrr}
                  </span>
                  <span className="text-[var(--muted)]">
                    Audited by role: {verifiedSnapshot.verifiedBy.role}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <StateNotice
              variant="empty"
              title="Server Release Gate Probe Available After Sign-In"
              message="Independent TypeScript mathematical reference verification ran locally above. Sign in to run live PostgreSQL connectivity, Python sandbox capability, and RAG benchmark probes."
            />
          )}
        </div>
      )}

      {activeTab === 'traceability' && (
        <div className="space-y-4">
          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Requirement</th>
                  <th className="px-3.5 py-2.5 font-semibold">Priority</th>
                  <th className="px-3.5 py-2.5 font-semibold">Violating Failure &amp; Evidence</th>
                  <th className="px-3.5 py-2.5 font-semibold">Suites &amp; Known Limitation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {strategy.traceabilityMatrix.map((row) => (
                  <tr key={row.requirementId} className="align-top">
                    <td className="px-3.5 py-3">
                      <div className="font-mono font-bold text-[var(--ink)]">{row.requirementId}</div>
                      <div className="font-semibold text-[var(--ink-2)] mt-0.5">{row.component}</div>
                      <div className="text-[11px] text-[var(--muted)]">{row.sourceDoc}</div>
                    </td>
                    <td className="px-3.5 py-3">
                      <NonColorStatusBadge
                        tone={row.riskPriority === 'Critical' ? 'error' : row.riskPriority === 'High' ? 'warning' : 'nominal'}
                        label={row.riskPriority}
                      />
                    </td>
                    <td className="px-3.5 py-3 text-[var(--ink-2)] max-w-md space-y-1">
                      <div>
                        <strong>Failure:</strong> {row.violatingFailure}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        <strong>Evidence:</strong> {row.revealingEvidence}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-[11px] max-w-md space-y-1">
                      <div className="font-mono text-[var(--teal)]">{row.verificationSuites.join(', ')}</div>
                      <div className="text-[var(--muted)]">{row.knownLimitations}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="studio-card-inset p-3.5 space-y-1.5">
              <div className="font-display font-bold text-[var(--ink)]">Pull Request Fast Gates (§20.1)</div>
              <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                {strategy.ciGates.pullRequest.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
            <div className="studio-card-inset p-3.5 space-y-1.5">
              <div className="font-display font-bold text-[var(--ink)]">Main Branch Gates (§20.2)</div>
              <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                {strategy.ciGates.mainBranch.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
            <div className="studio-card-inset p-3.5 space-y-1.5">
              <div className="font-display font-bold text-[var(--ink)]">Nightly Deep Suites (§20.3)</div>
              <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                {strategy.ciGates.nightlyDeep.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'risks_rollback' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {strategy.residualRisks.map((risk) => (
              <div key={risk.id} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--ink)]">
                    {risk.id} · {risk.domain}
                  </span>
                  <NonColorStatusBadge
                    tone={risk.severity === 'High' || risk.severity === 'Critical' ? 'warning' : 'nominal'}
                    label={`${risk.severity} · ${risk.owner}`}
                  />
                </div>
                <p className="text-[var(--ink-2)] leading-relaxed">{risk.description}</p>
                <p className="text-[11px] text-[var(--muted)]">
                  <strong>Mitigation:</strong> {risk.mitigation}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Rollback Trigger (§24)</th>
                  <th className="px-3.5 py-2.5 font-semibold">Application &amp; DB Recovery</th>
                  <th className="px-3.5 py-2.5 font-semibold">In-Flight Jobs &amp; User Notice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {strategy.rollbackPlan.map((step) => (
                  <tr key={step.id} className="align-top">
                    <td className="px-3.5 py-3">
                      <div className="font-mono font-bold text-[var(--ink)]">{step.id}</div>
                      <div className="text-[var(--ink-2)] mt-0.5">{step.trigger}</div>
                    </td>
                    <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                      <div>
                        <strong>App:</strong> {step.applicationAction}
                      </div>
                      <div className="text-[var(--muted)]">
                        <strong>DB:</strong> {step.databaseHandling}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] space-y-1">
                      <div>
                        <strong>Jobs:</strong> {step.inFlightJobHandling}
                      </div>
                      <div className="text-[var(--muted)]">
                        <strong>Notice:</strong> {step.userNotification}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
