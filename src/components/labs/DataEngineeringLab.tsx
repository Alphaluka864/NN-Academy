import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import {
  SAMPLE_CSV_DATASETS,
  runDataPipelineAndFeatureExperiment,
  validateAndIngestCsv,
} from '../../engine/dataEngineering';
import { SimulationSnapshot } from '../../types/academy';
import {
  Database,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  GitBranch,
  FileSpreadsheet,
} from 'lucide-react';

type DataSubTab = 'ingestion' | 'features' | 'lineage';

export const DataEngineeringLab: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
}> = ({ onSnapshotChange, onValidationPass }) => {
  const [subTab, setSubTab] = useState<DataSubTab>('ingestion');
  const [presetKey, setPresetKey] = useState<'clean-circle' | 'dirty-outliers' | 'leaky-split'>('dirty-outliers');
  const [csvText, setCsvText] = useState(SAMPLE_CSV_DATASETS['dirty-outliers']);
  const [includeRadialFeature, setIncludeRadialFeature] = useState(true);

  const ingestion = useMemo(() => validateAndIngestCsv(csvText), [csvText]);
  const featureExp = useMemo(
    () => runDataPipelineAndFeatureExperiment(includeRadialFeature),
    [includeRadialFeature]
  );

  useEffect(() => {
    onSnapshotChange({
      labId: 'data-engineering-lab',
      title: 'Data Engineering, Validation & Lineage Laboratory',
      selectedComponent: subTab.toUpperCase(),
      summaryMetrics:
        subTab === 'ingestion'
          ? {
              ValidRows: `${ingestion.validRows.length}/${ingestion.totalLines}`,
              Dropped: ingestion.droppedRows,
              Gate: ingestion.pipelinePassed ? 'PASSED' : 'BLOCKED',
              Hash: ingestion.datasetHash,
            }
          : {
              RawLinearAcc: `${(featureExp.rawLinearValAcc * 100).toFixed(1)}%`,
              EngineeredAcc: `${(featureExp.engineeredRadialValAcc * 100).toFixed(1)}%`,
              Lift: `${featureExp.liftPct >= 0 ? '+' : ''}${featureExp.liftPct.toFixed(1)}%`,
              LeakyDrift: `${featureExp.leakyScalerDriftPct.toFixed(2)}%`,
            },
    });
  }, [subTab, ingestion, featureExp, onSnapshotChange]);

  const loadPreset = (key: 'clean-circle' | 'dirty-outliers' | 'leaky-split') => {
    setPresetKey(key);
    setCsvText(SAMPLE_CSV_DATASETS[key]);
    onValidationPass?.('exploration-complete');
  };

  return (
    <LabShell
      title="Data Engineering, Validation & Lineage Laboratory"
      subtitle="Audit raw CSV ingestion, enforce schema/null/outlier gates, quantify train-only scaling vs feature-engineering lift, and inspect data lineage"
      selectedComponent={subTab === 'ingestion' ? ingestion.datasetHash : subTab.toUpperCase()}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ingestion' as const, label: '01. Ingestion & Schema Gate', icon: FileSpreadsheet },
              { id: 'features' as const, label: '02. Feature Engineering & Leakage', icon: Sparkles },
              { id: 'lineage' as const, label: '03. Pipeline Data Lineage', icon: GitBranch },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSubTab(t.id);
                    onValidationPass?.('exploration-complete');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    subTab === t.id ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <span className="font-mono tabular-nums text-[var(--muted)]">
            Manifest Hash: <strong className="text-[var(--teal)]">{ingestion.datasetHash}</strong>
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4 text-xs">
          {subTab === 'ingestion' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Valid / Total Rows</div>
                  <div className="text-base font-bold text-[var(--ink)] mt-1">
                    {ingestion.validRows.length} / {ingestion.totalLines}
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Dropped Malformed</div>
                  <div
                    className={`text-base font-bold mt-1 ${
                      ingestion.droppedRows > 0 ? 'text-[var(--amber)]' : 'text-[var(--emerald)]'
                    }`}
                  >
                    {ingestion.droppedRows}
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Class Balance (0 / 1)</div>
                  <div className="text-base font-bold text-[var(--ink)] mt-1">
                    {ingestion.classBalance.c0} / {ingestion.classBalance.c1}
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Ingestion Gate</div>
                  <div
                    className={`text-sm font-bold mt-1.5 inline-flex items-center gap-1 ${
                      ingestion.pipelinePassed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                    }`}
                  >
                    {ingestion.pipelinePassed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    {ingestion.pipelinePassed ? 'PASSED' : 'BLOCKED'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[var(--ink-2)] mb-1">
                  Editable Raw CSV Ingestion Buffer (x1, x2, y)
                </label>
                <textarea
                  rows={7}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    onValidationPass?.('exploration-complete');
                  }}
                  className="w-full p-3 rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] font-mono text-xs text-[var(--ink)] leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <div className="font-display font-bold text-[var(--ink)]">
                  Schema, Null &amp; Domain Diagnostic Log ({ingestion.issues.length})
                </div>
                {ingestion.issues.map((issue, idx) => (
                  <div
                    key={`${issue.code}-${idx}`}
                    className={`studio-card-inset p-2.5 flex items-start justify-between gap-2 font-mono text-[11px] ${
                      issue.severity === 'error'
                        ? 'border-[var(--amber)] text-[var(--amber)]'
                        : issue.severity === 'warning'
                          ? 'text-[var(--amber)]'
                          : 'text-[var(--emerald)]'
                    }`}
                  >
                    <span>
                      <strong>[{issue.code}]</strong> {issue.message}
                    </span>
                    <span className="uppercase shrink-0">{issue.severity}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'features' && (
            <div className="space-y-3 font-mono tabular-nums">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="studio-card-inset p-3.5 border-[var(--amber)]/50">
                  <div className="text-[var(--muted)]">Raw (x₁, x₂) Linear Baseline</div>
                  <div className="text-lg font-bold text-[var(--amber)] mt-1">
                    {(featureExp.rawLinearValAcc * 100).toFixed(1)}% Val Acc
                  </div>
                  <div className="text-[11px] font-sans text-[var(--muted)] mt-0.5">
                    Linear hyperplane cannot separate concentric rings
                  </div>
                </div>
                <div className="studio-card-inset p-3.5 border-[var(--teal)]/60">
                  <div className="text-[var(--muted)]">Engineered Feature Linear Net</div>
                  <div className="text-lg font-bold text-[var(--teal)] mt-1">
                    {(featureExp.engineeredRadialValAcc * 100).toFixed(1)}% Val Acc
                  </div>
                  <div className="text-[11px] font-sans text-[var(--muted)] mt-0.5">
                    Features: {featureExp.engineeredFeatureNames.join(', ')}
                  </div>
                </div>
                <div className="studio-card-inset p-3.5 border-[var(--emerald)]/60">
                  <div className="text-[var(--muted)]">Feature Engineering Lift</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      featureExp.liftPct > 20 ? 'text-[var(--emerald)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {featureExp.liftPct >= 0 ? '+' : ''}
                    {featureExp.liftPct.toFixed(1)}%
                  </div>
                  <div className="text-[11px] font-sans text-[var(--muted)] mt-0.5">
                    Avoided leaky full-split scaler drift ({featureExp.leakyScalerDriftPct.toFixed(2)}%)
                  </div>
                </div>
              </div>

              <div className="studio-card-inset p-3.5 font-sans text-xs text-[var(--ink-2)] leading-relaxed">
                <strong className="text-[var(--ink)]">Engineering Insight:</strong> Lifting raw Euclidean
                coordinates into radial distance{' '}
                <code className="font-mono text-[var(--teal)]">r² = x₁² + x₂²</code> makes concentric circles
                linearly separable using a single 3-parameter neuron without hidden layers. Always fit
                normalization statistics strictly on the training fold before transforming validation/test rows.
              </div>
            </div>
          )}

          {subTab === 'lineage' && (
            <div className="space-y-3">
              <svg
                viewBox="0 0 680 118"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                {featureExp.lineageStages.map((st, idx) => {
                  const x = 14 + idx * 134;
                  const fill = st.status === 'verified' ? 'var(--teal)' : 'var(--amber)';
                  return (
                    <g key={st.stage}>
                      {idx < featureExp.lineageStages.length - 1 && (
                        <line
                          x1={x + 116}
                          y1={56}
                          x2={x + 134}
                          y2={56}
                          stroke="var(--muted)"
                          strokeWidth={1.6}
                        />
                      )}
                      <rect
                        x={x}
                        y={22}
                        width={116}
                        height={68}
                        rx={8}
                        fill="var(--sheet)"
                        stroke={fill}
                        strokeWidth={1.8}
                      />
                      <text
                        x={x + 58}
                        y={44}
                        textAnchor="middle"
                        style={{ fill: 'var(--ink)' }}
                        className="text-[10px] font-display font-bold"
                      >
                        {st.stage}
                      </text>
                      <text
                        x={x + 58}
                        y={64}
                        textAnchor="middle"
                        style={{ fill }}
                        className="text-[9px] font-mono uppercase font-bold"
                      >
                        {st.status}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="space-y-2">
                {featureExp.lineageStages.map((st) => (
                  <div
                    key={st.stage}
                    className="studio-card-inset p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-display font-bold text-[var(--ink)]">{st.stage}</span>
                    <span className="font-mono text-[11px] text-[var(--ink-2)]">{st.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-semibold">
            Standardization &amp; Kernel Feature Map Statistics
          </div>
          <div>
            x_norm = (x − μ_train) / σ_train · μ₁={ingestion.meanX1.toFixed(3)} (σ={ingestion.stdX1.toFixed(3)}), μ₂=
            {ingestion.meanX2.toFixed(3)} (σ={ingestion.stdX2.toFixed(3)})
          </div>
          <div>
            Radial Kernel φ(x₁, x₂) = [x₁² + x₂² − 0.35, x₁·x₂] collapses radial boundaries to a single threshold
          </div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
          <div className="flex items-center gap-1.5 text-[var(--ink)] font-semibold">
            <Database className="w-3.5 h-3.5 text-[var(--teal)]" />
            Dataset Artifact Provenance ({ingestion.datasetHash})
          </div>
          <div>
            Stratified 80/20 Train/Val Split · Leakage Shield: scaler fit on train fold only
          </div>
        </div>
      }
      controls={
        <div className="space-y-3 text-xs">
          <div>
            <div className="font-semibold text-[var(--muted)] mb-1.5">CSV Ingestion Presets</div>
            <div className="space-y-1.5">
              {[
                { id: 'dirty-outliers' as const, label: 'Dirty CSV (NaN, Null & Outliers)' },
                { id: 'clean-circle' as const, label: 'Clean Concentric CSV' },
                { id: 'leaky-split' as const, label: 'Imbalanced / Small CSV' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadPreset(p.id)}
                  className={`w-full text-left px-2.5 py-2 font-semibold ${
                    presetKey === p.id ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--line)] space-y-2">
            <div className="font-semibold text-[var(--muted)]">Feature Transform Toggle</div>
            <button
              type="button"
              onClick={() => {
                setIncludeRadialFeature((v) => !v);
                setSubTab('features');
                onValidationPass?.('exploration-complete');
              }}
              className={`w-full py-2 px-3 font-semibold ${
                includeRadialFeature ? 'btn-pop' : 'btn-studio'
              }`}
            >
              {includeRadialFeature
                ? 'Radial Feature φ(r²) ENABLED'
                : 'Enable Radial Kernel Feature φ(r²)'}
            </button>
          </div>
        </div>
      }
    />
  );
};
