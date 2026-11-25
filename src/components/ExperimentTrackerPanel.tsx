import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  GitCompare,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createExperimentComparisonApi,
  createReproductionAttemptApi,
  ExperimentRunDetailRecord,
  ExperimentRunRecord,
  getRunDetailApi,
  listExperimentRunsApi,
  listTrackedExperiments,
  retryRunApi,
  setExperimentTagsApi,
  TrackedExperimentSummary,
  verifyArtifactIntegrityApi,
} from '../api/experiments';
import { downloadAuthorizedArtifact } from '../api/client';
import { ExperimentComparisonReport, ReproducibilityLevelNumber } from '../types/academy';
import { NonColorStatusBadge, StateNotice } from './ui/DesignSystem';

interface ExperimentTrackerPanelProps {
  labFilter?: string;
  compact?: boolean;
}

function statusToBadgeTone(
  status: string
): 'nominal' | 'warning' | 'error' | 'running' | 'offline' {
  switch (status) {
    case 'COMPLETED':
      return 'nominal';
    case 'RUNNING':
    case 'QUEUED':
    case 'SCHEDULED':
    case 'STARTING':
      return 'running';
    case 'CANCELLED':
    case 'CREATED':
      return 'warning';
    case 'FAILED':
    case 'TIMED_OUT':
    case 'RESOURCE_EXHAUSTED':
      return 'error';
    default:
      return 'offline';
  }
}

function levelShortCode(level: ReproducibilityLevelNumber | null | undefined): string {
  if (level === null || level === undefined) return 'L0';
  return `L${level}`;
}

export const ExperimentTrackerPanel: React.FC<ExperimentTrackerPanelProps> = ({
  labFilter,
  compact = false,
}) => {
  const { firebaseUser, authFetch } = useAuth();
  const [experiments, setExperiments] = useState<TrackedExperimentSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [datasetFilter, setDatasetFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [baselineOnly, setBaselineOnly] = useState(false);

  // Expanded experiment runs & selected run detail
  const [expandedExpId, setExpandedExpId] = useState<string | null>(null);
  const [runsByExp, setRunsByExp] = useState<Record<string, ExperimentRunRecord[]>>({});
  const [selectedRunDetail, setSelectedRunDetail] = useState<ExperimentRunDetailRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Tag assignment input
  const [tagInput, setTagInput] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Comparison selection
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [comparisonReport, setComparisonReport] = useState<
    (ExperimentComparisonReport & { id: string }) | null
  >(null);
  const [comparing, setComparing] = useState(false);

  // Reproduction attempt state
  const [reproResultNote, setReproResultNote] = useState<string | null>(null);
  const [reproducing, setReproducing] = useState(false);
  const [verifyingArtId, setVerifyingArtId] = useState<string | null>(null);

  const loadExperiments = useCallback(async () => {
    if (!firebaseUser) {
      setExperiments([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await listTrackedExperiments(authFetch, {
        labId: labFilter,
        q: queryText.trim() || undefined,
        status: statusFilter || undefined,
        datasetId: datasetFilter || undefined,
        tag: tagFilter.trim() || undefined,
        isBaseline: baselineOnly,
        limit: 40,
      });
      setExperiments(items);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch tracked experiments.'
      );
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, authFetch, labFilter, queryText, statusFilter, datasetFilter, tagFilter, baselineOnly]);

  useEffect(() => {
    void loadExperiments();
  }, [loadExperiments]);

  const handleExpandExperiment = async (expId: string) => {
    if (expandedExpId === expId) {
      setExpandedExpId(null);
      return;
    }
    setExpandedExpId(expId);
    try {
      const runs = await listExperimentRunsApi(authFetch, expId);
      setRunsByExp((prev) => ({ ...prev, [expId]: runs }));
      if (runs[0]) {
        void handleSelectRun(runs[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to list experiment runs.');
    }
  };

  const handleSelectRun = async (runId: string) => {
    setDetailLoading(true);
    setReproResultNote(null);
    try {
      const detail = await getRunDetailApi(authFetch, runId);
      setSelectedRunDetail(detail);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load run detail.');
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleCompareRun = (runId: string) => {
    setSelectedForCompare((prev) =>
      prev.includes(runId) ? prev.filter((id) => id !== runId) : [...prev, runId]
    );
  };

  const handleRunComparison = async () => {
    if (selectedForCompare.length < 2) return;
    setComparing(true);
    setErrorMsg(null);
    try {
      const report = await createExperimentComparisonApi(authFetch, {
        name: `Comparison (${selectedForCompare.length} runs)`,
        runIds: selectedForCompare,
        baselineRunId: selectedForCompare[0],
      });
      setComparisonReport(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleReproduceRun = async (runId: string) => {
    setReproducing(true);
    setReproResultNote(null);
    setErrorMsg(null);
    try {
      const res = await createReproductionAttemptApi(authFetch, runId);
      setReproResultNote(
        `Reproduction Run #${res.attemptRun.run.runNumber} completed · Tolerance: ${
          res.toleranceReport.withinNumericalTolerance ? 'WITHIN TOLERANCE' : 'OUT OF TOLERANCE'
        } (Exact: ${res.toleranceReport.exactMatch ? 'Yes' : 'No'}) · Updated Level: ${
          res.updatedSourceAssessment.levelLabel
        }`
      );
      await handleSelectRun(runId);
      const runs = await listExperimentRunsApi(authFetch, res.attemptRun.run.experimentId);
      setRunsByExp((prev) => ({ ...prev, [res.attemptRun.run.experimentId]: runs }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reproduction attempt failed.');
    } finally {
      setReproducing(false);
    }
  };

  const handleRetryRun = async (runId: string) => {
    setErrorMsg(null);
    try {
      const retried = await retryRunApi(authFetch, runId, {
        retryReason: 'Manual retry from Experiment Tracker UI',
      });
      setActionMessage(
        `Created new retry Run #${retried.run.runNumber} (original failed/prior run preserved).`
      );
      const runs = await listExperimentRunsApi(authFetch, retried.run.experimentId);
      setRunsByExp((prev) => ({ ...prev, [retried.run.experimentId]: runs }));
      setSelectedRunDetail(retried);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create retry run.');
    }
  };

  const handleVerifyArtifact = async (artifactId: string, runId: string) => {
    setVerifyingArtId(artifactId);
    setErrorMsg(null);
    try {
      const report = await verifyArtifactIntegrityApi(authFetch, artifactId);
      setActionMessage(
        report.valid
          ? `Artifact ${artifactId} SHA-256 verified.`
          : `Integrity alert: ${report.reason ?? 'Checksum mismatch detected.'}`
      );
      await handleSelectRun(runId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Artifact verification failed.');
    } finally {
      setVerifyingArtId(null);
    }
  };

  const handleAssignTags = async (experimentId: string) => {
    const parsed = tagInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length === 0) return;
    try {
      await setExperimentTagsApi(authFetch, experimentId, parsed);
      setTagInput('');
      setActionMessage(`Updated tags: ${parsed.join(', ')}`);
      await loadExperiments();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tag update failed.');
    }
  };

  const metricSeriesPoints = useMemo(() => {
    if (!selectedRunDetail) return [];
    return selectedRunDetail.metrics
      .filter((m) => m.isFinite && m.numericValue !== null)
      .slice(0, 60);
  }, [selectedRunDetail]);

  if (!firebaseUser) {
    return (
      <StateNotice
        variant="offline"
        title="Sign In Required for Persistent Experiment Tracking"
        message="Cloud run history, frozen configuration hashes, SHA-256 artifact verification, and multi-run comparisons persist per learner account."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Search/Filter Toolbar */}
      <div className="studio-card-inset p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--teal)] shrink-0" />
            <span className="text-xs font-display font-bold text-[var(--ink)]">
              Cloud Experiment Registry &amp; Reproducibility Tracker
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedForCompare.length >= 2 && (
              <button
                type="button"
                onClick={handleRunComparison}
                disabled={comparing}
                className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <GitCompare className="w-3.5 h-3.5" />
                {comparing ? 'Comparing…' : `Compare (${selectedForCompare.length}) Runs`}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadExperiments()}
              className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
          <label className="relative block">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search title, hypothesis, tag..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-2.5 py-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="RUNNING">RUNNING</option>
            <option value="CREATED">CREATED</option>
          </select>
          <select
            value={datasetFilter}
            onChange={(e) => setDatasetFilter(e.target.value)}
            aria-label="Filter by dataset"
            className="px-2.5 py-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          >
            <option value="">All Datasets</option>
            <option value="xor">xor</option>
            <option value="circle">circle</option>
            <option value="moons">moons</option>
            <option value="spiral">spiral</option>
            <option value="linear">linear</option>
          </select>
          <input
            type="text"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            placeholder="Tag filter..."
            className="px-2.5 py-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
          />
          <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--sheet)] text-[var(--ink-2)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={baselineOnly}
              onChange={(e) => setBaselineOnly(e.target.checked)}
              className="accent-[var(--teal)]"
            />
            <span className="whitespace-nowrap">Baselines only</span>
          </label>
        </div>
      </div>

      {errorMsg && (
        <StateNotice variant="error" title="Tracker Operation Alert" message={errorMsg} />
      )}

      {actionMessage && (
        <div
          role="status"
          className="studio-card-inset px-3.5 py-2 text-xs font-mono text-[var(--teal)] flex items-center justify-between gap-2"
        >
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-[var(--muted)] hover:text-[var(--ink)]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Comparison Matrix (when 2+ runs compared) */}
      {comparisonReport && (
        <div className="studio-card p-4 space-y-3 border-[var(--teal)]/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-[var(--teal)]" />
              <span className="text-xs font-display font-bold text-[var(--ink)]">
                {comparisonReport.name}
              </span>
              <span className="px-2 py-0.5 rounded-md border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-[10px] font-semibold text-[var(--ink)]">
                {comparisonReport.comparabilityStatus}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setComparisonReport(null)}
              className="btn-studio px-2 py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              Close Comparison
            </button>
          </div>

          {comparisonReport.comparabilityWarnings.length > 0 && (
            <div className="space-y-1.5">
              {comparisonReport.comparabilityWarnings.map((w, idx) => (
                <div
                  key={`${w.code}-${idx}`}
                  className="p-2.5 rounded-md border border-[var(--amber)]/50 bg-[var(--amber-soft)] text-xs flex items-start gap-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-mono font-bold text-[var(--ink)]">
                      [{w.severity}] {w.code}
                    </div>
                    <div className="text-[var(--ink-2)]">{w.message}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {comparisonReport.metricComparisons.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="py-1.5 pr-3">Metric (Split)</th>
                    {comparisonReport.runSummaries.map((rs) => (
                      <th key={rs.runId} className="py-1.5 pr-3">
                        Run #{rs.runNumber} {rs.isBaseline ? '(Baseline)' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
                  {comparisonReport.metricComparisons.map((mc) => (
                    <tr key={`${mc.metricName}-${mc.split}`}>
                      <td className="py-1.5 pr-3 font-semibold text-[var(--ink)]">
                        {mc.metricName} ({mc.split})
                      </td>
                      {comparisonReport.runSummaries.map((rs) => {
                        const cell = mc.valuesByRun[rs.runId];
                        return (
                          <td key={rs.runId} className="py-1.5 pr-3">
                            {cell ? (
                              <span>
                                {cell.isFinite && cell.value !== null
                                  ? cell.value.toFixed(4)
                                  : cell.rawValueText}
                                {cell.deltaFromBaseline !== null && !rs.isBaseline && (
                                  <span className="ml-1 text-[var(--muted)]">
                                    ({cell.deltaFromBaseline >= 0 ? '+' : ''}
                                    {cell.deltaFromBaseline.toFixed(4)})
                                  </span>
                                )}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {comparisonReport.configDiffs.length > 0 && (
            <div className="overflow-x-auto pt-2 border-t border-[var(--line)]">
              <div className="text-[11px] font-display font-bold text-[var(--ink)] mb-1.5">
                Configuration Differences
              </div>
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="py-1 pr-3">Parameter Path</th>
                    {comparisonReport.runSummaries.map((rs) => (
                      <th key={rs.runId} className="py-1 pr-3">
                        Run #{rs.runNumber}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
                  {comparisonReport.configDiffs.slice(0, 12).map((diff) => (
                    <tr key={diff.path}>
                      <td className="py-1 pr-3 text-[var(--ink)]">{diff.path}</td>
                      {comparisonReport.runSummaries.map((rs) => (
                        <td key={rs.runId} className="py-1 pr-3">
                          {JSON.stringify(diff.valuesByRun[rs.runId])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Experiments List */}
      {loading && experiments.length === 0 ? (
        <StateNotice
          variant="loading"
          title="Loading Tracked Experiments"
          message="Querying immutable experiment records, run counts, and reproducibility levels."
        />
      ) : experiments.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No Matching Experiments"
          message="Create or run a cloud-saved experiment in Python Workspace or adjust the active search filters."
        />
      ) : (
        <div className="space-y-2.5">
          {experiments.map((exp) => {
            const isExpanded = expandedExpId === exp.id;
            const expRuns = runsByExp[exp.id] ?? [];
            return (
              <div key={exp.id} className="studio-card-inset p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExpandExperiment(exp.id)}
                        className="text-left text-xs font-display font-bold text-[var(--ink)] hover:text-[var(--teal)]"
                      >
                        {exp.title}
                      </button>
                      <NonColorStatusBadge
                        tone={statusToBadgeTone(exp.latestRunStatus ?? exp.status)}
                        label={exp.latestRunStatus ?? exp.status}
                      />
                      <span className="px-1.5 py-0.5 rounded border border-[var(--line)] bg-[var(--sheet)] font-mono text-[10px] text-[var(--ink-2)] tabular-nums">
                        {levelShortCode(exp.latestReproducibilityLevel)} · {exp.runCount} runs
                      </span>
                      {exp.hasBaselineRun && (
                        <span className="px-1.5 py-0.5 rounded border border-[var(--teal)]/40 bg-[var(--teal-soft)] font-mono text-[10px] text-[var(--teal)]">
                          BASELINE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                      {exp.datasetId}@{exp.datasetVersion} · seed {exp.seed} · {exp.runtimeEnvironment}
                      {exp.bestMetric &&
                        ` · Best ${exp.bestMetric.metricName}=${exp.bestMetric.numericValue.toFixed(4)}`}
                    </div>
                    {exp.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {exp.tags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--paper-2)] border border-[var(--line)] font-mono text-[10px] text-[var(--ink-2)]"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleExpandExperiment(exp.id)}
                    className="btn-studio px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    {isExpanded ? 'Hide Runs' : 'Inspect Runs'}
                  </button>
                </div>

                {isExpanded && (
                  <div className="pt-2.5 border-t border-[var(--line)] space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        placeholder="Add comma-separated tags (e.g. baseline, xor)"
                        className="flex-1 min-w-[200px] px-2.5 py-1 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAssignTags(exp.id)}
                        className="btn-studio px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                      >
                        Save Tags
                      </button>
                    </div>

                    {expRuns.length === 0 ? (
                      <div className="text-xs text-[var(--muted)] py-2">
                        No tracked execution runs recorded under this experiment yet.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {expRuns.map((r) => {
                          const checked = selectedForCompare.includes(r.id);
                          const isSelected = selectedRunDetail?.run.id === r.id;
                          return (
                            <div
                              key={r.id}
                              className={`p-2.5 rounded-md border flex flex-wrap items-center justify-between gap-2 text-xs ${
                                isSelected
                                  ? 'border-[var(--teal)] bg-[var(--sheet)]'
                                  : 'border-[var(--line)] bg-[var(--paper)]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCompareRun(r.id)}
                                  aria-label={`Select Run #${r.runNumber} for comparison`}
                                  className="accent-[var(--teal)]"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSelectRun(r.id)}
                                  className="font-mono font-bold text-[var(--ink)] hover:text-[var(--teal)] tabular-nums"
                                >
                                  Run #{r.runNumber}
                                </button>
                                <span className="px-1.5 py-0.5 rounded bg-[var(--paper-2)] font-mono text-[10px] text-[var(--muted)]">
                                  {r.runType}
                                </span>
                                <NonColorStatusBadge
                                  tone={statusToBadgeTone(r.status)}
                                  label={r.status}
                                />
                                {r.isPartial && (
                                  <span className="font-mono text-[10px] text-[var(--amber)]">
                                    PARTIAL
                                  </span>
                                )}
                                {r.hasNonFiniteMetrics && (
                                  <span className="font-mono text-[10px] text-[var(--error)]">
                                    NaN/Inf
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleSelectRun(r.id)}
                                  className="btn-studio px-2 py-1 text-[11px] whitespace-nowrap shrink-0"
                                >
                                  Inspect
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Detailed Run Inspector */}
      {!compact && (detailLoading || selectedRunDetail) && (
        <div className="studio-card p-4 space-y-4">
          {detailLoading ? (
            <StateNotice
              variant="loading"
              title="Loading Run Manifest & Metrics"
              message="Retrieving immutable configuration snapshot, time-series metrics, and reproducibility report."
            />
          ) : (
            selectedRunDetail && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-display font-bold text-[var(--ink)] tabular-nums">
                        Run #{selectedRunDetail.run.runNumber} Inspector ({selectedRunDetail.run.runType})
                      </span>
                      <NonColorStatusBadge
                        tone={statusToBadgeTone(selectedRunDetail.run.status)}
                        label={selectedRunDetail.run.status}
                      />
                      {selectedRunDetail.reproducibilityAssessment && (
                        <span className="px-2 py-0.5 rounded-md border border-[var(--line-strong)] bg-[var(--paper-2)] font-mono text-[10px] font-semibold text-[var(--ink)]">
                          {selectedRunDetail.reproducibilityAssessment.levelLabel}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                      Config SHA: {selectedRunDetail.configuration.configHash.slice(0, 16)} · Dataset:{' '}
                      {selectedRunDetail.run.datasetId}@{selectedRunDetail.run.datasetVersionLabel} · Env:{' '}
                      {selectedRunDetail.run.executionEnvironmentLabel}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRetryRun(selectedRunDetail.run.id)}
                      className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry as New Run
                    </button>
                    <button
                      type="button"
                      disabled={reproducing}
                      onClick={() => void handleReproduceRun(selectedRunDetail.run.id)}
                      className="btn-pop inline-flex items-center gap-1 px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      {reproducing ? 'Reproducing…' : 'Run Reproduction Attempt'}
                    </button>
                  </div>
                </div>

                {reproResultNote && (
                  <div className="p-2.5 rounded-md border border-[var(--teal)]/40 bg-[var(--teal-soft)] text-xs font-mono text-[var(--ink)]">
                    {reproResultNote}
                  </div>
                )}

                {selectedRunDetail.configuration.leakageWarnings.length > 0 && (
                  <div className="space-y-1.5">
                    {selectedRunDetail.configuration.leakageWarnings.map((lw, i) => (
                      <div
                        key={`${lw.code}-${i}`}
                        className="p-2.5 rounded-md border border-[var(--amber)]/60 bg-[var(--amber-soft)] text-xs flex items-start gap-2"
                      >
                        <ShieldAlert className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-mono font-bold text-[var(--ink)]">
                            Data Leakage Risk [{lw.severity}]: {lw.code}
                          </div>
                          <div className="text-[var(--ink-2)]">{lw.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedRunDetail.run.hasNonFiniteMetrics && (
                  <div className="p-2.5 rounded-md border border-[var(--error)]/50 bg-[var(--paper-2)] text-xs flex items-start gap-2">
                    <XCircle className="w-4 h-4 text-[var(--error)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-display font-bold text-[var(--error)]">
                        Numerical Instability Detected (NaN / Infinity)
                      </div>
                      <div className="text-[var(--ink-2)]">
                        Non-finite metric values were preserved verbatim and flagged rather than coerced.
                      </div>
                    </div>
                  </div>
                )}

                {/* Frozen Configuration & Reproducibility Evidence Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="font-display font-bold text-[var(--ink)]">
                      Frozen Configuration Snapshot &amp; Randomness Seeds
                    </div>
                    <pre className="font-mono text-[11px] text-[var(--ink-2)] overflow-x-auto max-h-44 overflow-y-auto leading-relaxed">
                      {JSON.stringify(selectedRunDetail.configuration.resolvedConfig, null, 2)}
                    </pre>
                    {selectedRunDetail.configuration.defaultsApplied.length > 0 && (
                      <div className="text-[10px] font-mono text-[var(--muted)]">
                        Defaults resolved ({selectedRunDetail.configuration.defaultsApplied.length}):{' '}
                        {selectedRunDetail.configuration.defaultsApplied.slice(0, 4).join(', ')}
                      </div>
                    )}
                  </div>

                  {selectedRunDetail.reproducibilityAssessment && (
                    <div className="studio-card-inset p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-[var(--ink)] flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[var(--teal)]" />
                          Reproducibility Assessment
                        </span>
                        <span className="font-mono text-[10px] text-[var(--muted)]">
                          Integrity: {selectedRunDetail.reproducibilityAssessment.dataIntegrityStatus}
                        </span>
                      </div>
                      <p className="text-[var(--ink-2)] leading-relaxed">
                        {selectedRunDetail.reproducibilityAssessment.summaryNote}
                      </p>
                      {selectedRunDetail.reproducibilityAssessment.missingInputs.length > 0 && (
                        <div className="space-y-0.5">
                          <div className="font-mono font-semibold text-[var(--amber)] text-[11px]">
                            Missing Inputs:
                          </div>
                          <ul className="list-disc pl-4 text-[11px] text-[var(--muted)]">
                            {selectedRunDetail.reproducibilityAssessment.missingInputs.map((m) => (
                              <li key={m}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="space-y-0.5">
                        <div className="font-mono font-semibold text-[var(--ink-2)] text-[11px]">
                          Determinism Limitations (§12.2):
                        </div>
                        <ul className="list-disc pl-4 text-[11px] text-[var(--muted)]">
                          {selectedRunDetail.reproducibilityAssessment.determinismLimitations.map(
                            (lim) => (
                              <li key={lim}>{lim}</li>
                            )
                          )}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {/* Metrics Series */}
                {selectedRunDetail.metrics.length > 0 && (
                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-[var(--ink)]">
                        Logged Metrics ({selectedRunDetail.metrics.length})
                      </span>
                      <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                        {metricSeriesPoints.length} finite points
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-44 overflow-y-auto">
                      <table className="w-full text-left font-mono text-[11px] tabular-nums">
                        <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                          <tr>
                            <th className="py-1 pr-3">Step</th>
                            <th className="py-1 pr-3">Metric</th>
                            <th className="py-1 pr-3">Split</th>
                            <th className="py-1 pr-3">Value</th>
                            <th className="py-1">Finite</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
                          {selectedRunDetail.metrics.map((m) => (
                            <tr key={m.id}>
                              <td className="py-1 pr-3">{m.step}</td>
                              <td className="py-1 pr-3 text-[var(--ink)]">{m.metricName}</td>
                              <td className="py-1 pr-3">{m.split}</td>
                              <td className="py-1 pr-3 font-semibold">
                                {m.isFinite && m.numericValue !== null
                                  ? m.numericValue.toFixed(6)
                                  : m.rawValueText}
                              </td>
                              <td className="py-1">
                                {m.isFinite ? (
                                  <span className="text-[var(--emerald)] inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Finite
                                  </span>
                                ) : (
                                  <span className="text-[var(--error)] inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" /> Non-Finite
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Run Artifacts & Integrity Verification */}
                {selectedRunDetail.artifacts.length > 0 && (
                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="font-display font-bold text-[var(--ink)]">
                      Artifacts &amp; SHA-256 Integrity ({selectedRunDetail.artifacts.length})
                    </div>
                    <div className="space-y-1.5">
                      {selectedRunDetail.artifacts.map((art) => (
                        <div
                          key={art.id}
                          className="p-2 rounded-md border border-[var(--line)] bg-[var(--sheet)] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--ink)] truncate">
                              {art.filename}{' '}
                              <span className="text-[var(--muted)] font-normal">
                                ({art.artifactType} · {art.accessPolicy})
                              </span>
                            </div>
                            <div className="text-[10px] text-[var(--muted)] tabular-nums">
                              sha256:{art.checksumSha256.slice(0, 16)} · {art.sizeBytes}B · Status:{' '}
                              <strong
                                className={
                                  art.integrityStatus === 'VERIFIED'
                                    ? 'text-[var(--emerald)]'
                                    : art.integrityStatus === 'CORRUPTED'
                                      ? 'text-[var(--error)]'
                                      : 'text-[var(--amber)]'
                                }
                              >
                                {art.integrityStatus}
                              </strong>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={verifyingArtId === art.artifactId}
                              onClick={() =>
                                void handleVerifyArtifact(art.artifactId, selectedRunDetail.run.id)
                              }
                              className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-[11px] whitespace-nowrap shrink-0"
                            >
                              <FileCheck2 className="w-3 h-3" />
                              {verifyingArtId === art.artifactId ? 'Verifying…' : 'Verify SHA-256'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadAuthorizedArtifact(
                                  authFetch,
                                  art.artifactId,
                                  art.filename
                                )
                              }
                              className="btn-studio px-2 py-1 text-[11px] whitespace-nowrap shrink-0"
                            >
                              Download
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Reproducibility Manifest Revisions */}
                {selectedRunDetail.latestManifest && (
                  <div className="studio-card-inset p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--ink)]">
                        Reproducibility Manifest (Rev {selectedRunDetail.latestManifest.revisionNumber} ·{' '}
                        v{selectedRunDetail.latestManifest.manifestSchemaVersion})
                      </span>
                      <span className="font-mono text-[10px] text-[var(--muted)]">
                        sha256:{selectedRunDetail.latestManifest.manifestSha256.slice(0, 16)}
                      </span>
                    </div>
                    <ol className="list-decimal pl-5 text-[11px] text-[var(--ink-2)] space-y-0.5">
                      {selectedRunDetail.reproducibilityAssessment?.reproductionProcedure.map(
                        (step) => (
                          <li key={step}>{step}</li>
                        )
                      )}
                    </ol>
                  </div>
                )}
              </>
            )
          )}
        </div>
      )}
    </div>
  );
};
