import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Code2,
  FolderGit2,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getDocument18StandardsOverview } from '../engine/repositoryStandards';
import { ACADEMY_QUERY_KEYS, academyQueryClient } from '../lib/queryClient';
import {
  fetchStandardsOverview,
  isStandardsForbiddenError,
  runRepositoryStandardsAudit,
} from '../api/standards';
import { RepositoryStandardsAuditReport } from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

type StandardsTab = 'boundaries' | 'standards' | 'workflow_governance';

export interface EngineeringStandardsPanelProps {
  initialTab?: StandardsTab;
  simulatedState?: 'loading' | 'error' | 'restricted';
}

export const EngineeringStandardsPanel: React.FC<EngineeringStandardsPanelProps> = ({
  initialTab = 'boundaries',
  simulatedState,
}) => {
  const { firebaseUser, sessionUser, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<StandardsTab>(initialTab);
  const [auditReport, setAuditReport] = useState<RepositoryStandardsAuditReport | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const isBrowserSignedIn = Boolean(firebaseUser) && typeof window !== 'undefined';
  const isPrivileged =
    Boolean(sessionUser) && (sessionUser?.role === 'instructor' || sessionUser?.role === 'admin');

  const localOverview = useMemo(() => getDocument18StandardsOverview(), []);

  const overviewQuery = useQuery(
    {
      queryKey: ACADEMY_QUERY_KEYS.standardsOverview(),
      queryFn: () => fetchStandardsOverview(authFetch),
      enabled: typeof window !== 'undefined' && !simulatedState,
    },
    academyQueryClient
  );

  const auditMutation = useMutation(
    {
      mutationFn: () => runRepositoryStandardsAudit(authFetch),
      onSuccess: (report) => {
        setAccessDeniedMessage(null);
        setAuditReport(report);
      },
      onError: (err) => {
        if (isStandardsForbiddenError(err)) {
          setAccessDeniedMessage(
            'Running the audited filesystem boundary & workflow scan requires Instructor or Admin privileges (HTTP 403).'
          );
        }
      },
    },
    academyQueryClient
  );

  const overview = overviewQuery.data ?? localOverview;

  const badgeTone = auditReport
    ? auditReport.overallPassed
      ? 'nominal'
      : 'error'
    : 'nominal';

  const badgeLabel = auditReport
    ? auditReport.overallPassed
      ? `Audit Passed · ${auditReport.filesScannedCount} Files · 0 Critical`
      : `Audit Issues · ${auditReport.criticalViolationCount} Critical`
    : `${overview.directoryOwnership.length} Ownership Layers · ${overview.definitionOfDone14.length}-Point DoD`;

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-label="Repository structure, coding standards and boundary governance console"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FolderGit2 className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Repository Architecture, Coding Standards &amp; Boundary Audit
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-3xl">
            Enforced monorepo directory ownership, cross-layer dependency rules, naming conventions, Git &amp; AI agent governance, 14-point Definition of Done, and live source boundary verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NonColorStatusBadge tone={badgeTone} label={badgeLabel} />
          {isBrowserSignedIn && (
            <button
              type="button"
              disabled={auditMutation.isPending || !isPrivileged}
              onClick={() => auditMutation.mutate()}
              title={
                isPrivileged
                  ? 'Scan src/ layers and repository workflow files via POST /api/v1/standards/audit'
                  : 'Requires Instructor or Admin role'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isPrivileged ? 'btn-pop' : 'btn-studio opacity-60 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              {auditMutation.isPending ? 'Auditing Repository...' : 'Run Boundary & Standards Audit'}
            </button>
          )}
        </div>
      </div>

      {simulatedState === 'loading' && (
        <StateNotice
          variant="loading"
          title="Auditing Repository Boundaries & Workflow Hygiene"
          message="Scanning frontend, API client, pure engine, and backend domain modules for forbidden cross-layer imports and secret hygiene..."
        />
      )}
      {simulatedState === 'error' && (
        <StateNotice
          variant="error"
          title="Live Repository Standards Audit Unavailable"
          message="Unable to execute POST /api/v1/standards/audit. Structural Document 18 governance rules remain inspectable."
        />
      )}
      {(simulatedState === 'restricted' || accessDeniedMessage) && (
        <StateNotice
          variant="empty"
          title="Repository Boundary Audit Restricted"
          message={
            accessDeniedMessage ||
            'Sign in with an Instructor or Admin account to execute audited filesystem scans via POST /api/v1/standards/audit.'
          }
        />
      )}

      {!simulatedState && auditMutation.isError && !accessDeniedMessage && (
        <StateNotice
          variant="error"
          title="Standards Audit Failed"
          message="Failed to execute live repository boundary audit."
          actionLabel="Retry"
          onAction={() => auditMutation.mutate()}
        />
      )}

      <div
        role="tablist"
        aria-label="Engineering standards sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5"
      >
        {(
          [
            { id: 'boundaries', label: 'Repository Boundaries & Audit' },
            { id: 'standards', label: 'Standards, Style & Workflow' },
            { id: 'workflow_governance', label: 'Phases, DoD & AI Agent Rules' },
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

      {activeTab === 'boundaries' && (
        <div className="space-y-4">
          {auditReport ? (
            <div className="studio-card-inset p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--ink)]">
                  Live Repository Boundary &amp; Hygiene Report ({auditReport.filesScannedCount} files scanned)
                </span>
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  <span className="text-[var(--emerald)]">
                    Critical: {auditReport.criticalViolationCount}
                  </span>
                  <span className="text-[var(--amber)]">
                    Warnings: {auditReport.warningCount}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                {auditReport.layerSummary.map((ls) => (
                  <div key={ls.layer} className="studio-card p-3 space-y-1">
                    <div className="font-mono font-bold text-[var(--ink)]">{ls.directory}</div>
                    <div className="text-[11px] font-mono tabular-nums text-[var(--ink-2)]">
                      {ls.filesScanned} files · {ls.criticalViolations} critical · {ls.warnings} warnings
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {auditReport.workflowChecks.map((wf) => (
                  <div key={wf.id} className="studio-card p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{wf.label}</span>
                      {wf.passed ? (
                        <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-mono font-semibold whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--error)] font-mono font-semibold whitespace-nowrap shrink-0">
                          <XCircle className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">{wf.detail}</div>
                  </div>
                ))}
              </div>

              {auditReport.findings.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--ink)]">Detected Findings</div>
                  {auditReport.findings.map((finding, idx) => (
                    <div
                      key={`${finding.filePath}-${finding.lineNumber}-${idx}`}
                      className="studio-card p-2.5 font-mono text-[11px] text-[var(--ink-2)]"
                    >
                      [{finding.severity}] {finding.ruleId} · {finding.filePath}:{finding.lineNumber} — {finding.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <StateNotice
              variant="empty"
              title="Live Filesystem Boundary Audit Ready"
              message="Authorized Instructor or Admin users can run POST /api/v1/standards/audit to scan src/components, src/api, src/engine, src/backend/modules, and workflow configuration files."
            />
          )}

          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--sheet)] border-b border-[var(--line)] text-[var(--muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Directory &amp; Layer</th>
                  <th className="px-3.5 py-2.5 font-semibold">Primary Responsibility</th>
                  <th className="px-3.5 py-2.5 font-semibold">Allowed Dependencies</th>
                  <th className="px-3.5 py-2.5 font-semibold">Prohibited Dependencies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {overview.directoryOwnership.map((dir) => (
                  <tr key={dir.directory} className="align-top">
                    <td className="px-3.5 py-3 space-y-1">
                      <div className="font-mono font-bold text-[var(--ink)]">{dir.directory}</div>
                      <div className="font-mono text-[10px] text-[var(--teal)]">
                        {dir.targetMonorepoMapping}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-[11px] text-[var(--ink-2)] max-w-sm">
                      {dir.responsibility}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[11px] text-[var(--emerald)]">
                      {dir.allowedDependencies.join(', ')}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[11px] text-[var(--error)]">
                      {dir.prohibitedDependencies.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {overview.boundaryRules.map((rule) => (
              <div key={rule.id} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--ink)]">{rule.id}</span>
                  <NonColorStatusBadge tone="nominal" label={rule.sourceLayer} />
                </div>
                <div className="font-mono text-[11px] text-[var(--error)]">
                  Forbids: {rule.forbiddenTarget}
                </div>
                <p className="text-[11px] text-[var(--ink-2)]">{rule.rationale}</p>
                <div className="font-mono text-[10px] text-[var(--muted)]">
                  Enforced by: {rule.enforcementMechanism}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'standards' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                Naming Conventions (§10.1)
              </div>
              <div className="divide-y divide-[var(--line)]">
                {overview.namingConventions.map((nc) => (
                  <div key={nc.item} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--ink-2)]">{nc.item}</span>
                    <span className="font-mono text-[11px] text-[var(--teal)]">
                      {nc.convention} ({nc.example})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                Git Branching, Commits &amp; PR Standards (§12)
              </div>
              <div className="space-y-1.5 text-[11px]">
                {overview.gitWorkflow.branchTypes.map((bt) => (
                  <div key={bt.pattern} className="flex items-start justify-between gap-2">
                    <span className="font-mono font-bold text-[var(--ink)] shrink-0">
                      {bt.pattern}
                    </span>
                    <span className="text-[var(--ink-2)] text-right">{bt.purpose}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--line)] pt-2 space-y-1">
                <div className="font-semibold text-[var(--ink)]">
                  Commit Format: <span className="font-mono text-[var(--teal)]">{overview.gitWorkflow.commitFormat}</span>
                </div>
                <ul className="list-disc list-inside font-mono text-[10px] text-[var(--muted)] space-y-0.5">
                  {overview.gitWorkflow.commitExamples.map((ex) => (
                    <li key={ex}>{ex}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                TypeScript, Frontend &amp; Python Quality Tooling (§10.2–§10.3)
              </div>
              <ul className="list-disc list-inside text-[11px] text-[var(--ink-2)] space-y-1">
                {overview.qualityTooling.typescriptAndFrontend.map((t) => (
                  <li key={t}>{t}</li>
                ))}
                {overview.qualityTooling.pythonWorkerAndFutureApi.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>

            <div className="studio-card-inset p-4 space-y-2 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                Code Readability &amp; Pull Request Checklist (§10.4, §12.3)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                <div>
                  <div className="font-semibold text-[var(--emerald)] mb-1">Prefer</div>
                  <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                    {overview.qualityTooling.readabilityPrefer.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-[var(--error)] mb-1">Avoid</div>
                  <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                    {overview.qualityTooling.readabilityAvoid.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'workflow_governance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {overview.developmentPhases.map((phase) => (
              <div key={phase.phase} className="studio-card-inset p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--ink)]">
                    Phase {phase.phase}
                  </span>
                  <NonColorStatusBadge
                    tone={phase.academyImplementationStatus === 'IMPLEMENTED' ? 'nominal' : 'warning'}
                    label={phase.academyImplementationStatus}
                  />
                </div>
                <div className="font-semibold text-[var(--ink)]">{phase.title}</div>
                <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                  {phase.deliverables.join(' · ')}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset p-4 space-y-2 text-xs">
              <div className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                14-Point Engineering Definition of Done (§19)
              </div>
              <div className="space-y-1.5 text-[11px]">
                {overview.definitionOfDone14.map((item) => (
                  <div
                    key={item.step}
                    className="border-t border-[var(--line)] pt-1.5 flex flex-wrap justify-between gap-2"
                  >
                    <span className="text-[var(--ink-2)] font-medium">
                      {item.step}. {item.criterion}
                    </span>
                    <span className="font-mono text-[var(--teal)]">{item.verificationEvidence}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-4 space-y-3 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                AI Development Agent Governance (§17)
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="font-semibold text-[var(--ink)]">Required Before &amp; After Edits</div>
                <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                  {overview.aiAgentGovernance.requiredBeforeChange.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                  {overview.aiAgentGovernance.requiredAfterChange.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-[var(--line)] pt-2 space-y-1 text-[11px]">
                <div className="font-semibold text-[var(--error)]">Prohibited Behaviors</div>
                <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                  {overview.aiAgentGovernance.prohibitedBehaviors.map((bad) => (
                    <li key={bad}>{bad}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {overview.finalPrinciples.map((p) => (
              <div key={p.number} className="studio-card-inset p-3 space-y-1 text-xs">
                <div className="font-mono font-bold text-[var(--teal)] tabular-nums">
                  Principle {p.number}
                </div>
                <div className="font-semibold text-[var(--ink)] text-[11px]">{p.principle}</div>
                <div className="text-[11px] text-[var(--muted)]">{p.explanation}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
