import React, { useState, useEffect } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import { DatasetId } from '../../engine/mlp';
import {
  ConclusionDefenseEvaluation,
  MultiSeedAblationReport,
  RESEARCH_PRESETS,
  ResearchPreset,
  SequenceArchitectureComparisonReport,
  evaluateConclusionDefense,
  runMultiSeedAblation,
  runSequenceArchitectureComparison,
} from '../../engine/advancedEngineering';
import { ActivationType, ResearchDossierEntry, SimulationSnapshot } from '../../types/academy';
import {
  FlaskConical,
  FileText,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Layers,
  GitCompare,
  Download,
} from 'lucide-react';
import { ExperimentTrackerPanel } from '../ExperimentTrackerPanel';

const OPEN_RESEARCH_QUESTIONS: {
  id: string;
  label: string;
  question: string;
  datasetId: DatasetId;
  baseAct: ActivationType;
  varAct: ActivationType;
  baseOpt: 'sgd' | 'adam';
  varOpt: 'sgd' | 'adam';
  baseWidth: number;
  varWidth: number;
}[] = [
  {
    id: 'open-init-symmetry',
    label: 'Open Q1: Gelu vs ReLU Smoothness',
    question:
      'Investigative Question: On intertwined spirals under Adam, does GELU smoothness outperform ReLU dead-neuron clipping at matched width=8?',
    datasetId: 'spiral',
    baseAct: 'relu',
    varAct: 'gelu',
    baseOpt: 'adam',
    varOpt: 'adam',
    baseWidth: 8,
    varWidth: 8,
  },
  {
    id: 'open-capacity-confound',
    label: 'Open Q2: Capacity Confound Audit',
    question:
      'Investigative Question: When scaling hidden width from 3 to 9 simultaneously with optimizer changes, can gains be causally attributed without a single-factor arm?',
    datasetId: 'moons',
    baseAct: 'sigmoid',
    varAct: 'tanh',
    baseOpt: 'sgd',
    varOpt: 'adam',
    baseWidth: 3,
    varWidth: 9,
  },
  {
    id: 'open-xor-minimal',
    label: 'Open Q3: Minimal XOR Saturation',
    question:
      'Investigative Question: At matched 4-unit capacity on XOR, does Sigmoid with SGD stall relative to Tanh with Adam across 3 paired seeds?',
    datasetId: 'xor',
    baseAct: 'sigmoid',
    varAct: 'tanh',
    baseOpt: 'sgd',
    varOpt: 'adam',
    baseWidth: 4,
    varWidth: 4,
  },
];

type ExperimentMode = 'ablation' | 'sequence-arch';

export interface ExperimentRunRecord {
  runId: string;
  timestamp: string;
  experimentType: ExperimentMode;
  datasetVersion: string;
  architecture: string;
  hyperparameters: string;
  seed: number;
  executionMode: 'BROWSER SIMULATION';
  measuredMetric: string;
  durationMs: number;
  verdict: string;
}

export const ResearchLaboratory: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onReportGenerated?: () => void;
  onSaveDossierEntry?: (entry: ResearchDossierEntry) => void;
  savedDossier?: ResearchDossierEntry[];
}> = ({ onSnapshotChange, onReportGenerated, onSaveDossierEntry, savedDossier = [] }) => {
  const [experimentMode, setExperimentMode] = useState<ExperimentMode>('ablation');
  const [hypothesis, setHypothesis] = useState(RESEARCH_PRESETS[0].hypothesis);
  const [datasetId, setDatasetId] = useState<DatasetId>(RESEARCH_PRESETS[0].datasetId);
  const [seed, setSeed] = useState(42);
  const [seedCount, setSeedCount] = useState(3);
  const [epochs, setEpochs] = useState(35);

  const [baseAct, setBaseAct] = useState<ActivationType>(RESEARCH_PRESETS[0].baseAct);
  const [baseOpt, setBaseOpt] = useState<'sgd' | 'adam'>(RESEARCH_PRESETS[0].baseOpt);
  const [baseWidth, setBaseWidth] = useState(RESEARCH_PRESETS[0].baseWidth);
  const [baseDepth, setBaseDepth] = useState(RESEARCH_PRESETS[0].baseDepth ?? 2);
  const [baseInit, setBaseInit] = useState<'xavier' | 'he'>(RESEARCH_PRESETS[0].baseInit ?? 'xavier');

  const [varAct, setVarAct] = useState<ActivationType>(RESEARCH_PRESETS[0].varAct);
  const [varOpt, setVarOpt] = useState<'sgd' | 'adam'>(RESEARCH_PRESETS[0].varOpt);
  const [varWidth, setVarWidth] = useState(RESEARCH_PRESETS[0].varWidth);
  const [varDepth, setVarDepth] = useState(RESEARCH_PRESETS[0].varDepth ?? 2);
  const [varInit, setVarInit] = useState<'xavier' | 'he'>(RESEARCH_PRESETS[0].varInit ?? 'xavier');

  // Sequence Architecture Comparison State (RNN vs LSTM vs Transformer)
  const [seqWhh, setSeqWhh] = useState(0.75);
  const [seqForgetBias, setSeqForgetBias] = useState(1.4);
  const [seqTemp, setSeqTemp] = useState(1.0);
  const [seqReport, setSeqReport] = useState<SequenceArchitectureComparisonReport | null>(null);

  const [report, setReport] = useState<MultiSeedAblationReport | null>(null);
  const [runRegistry, setRunRegistry] = useState<ExperimentRunRecord[]>([]);
  const [copiedRegistry, setCopiedRegistry] = useState(false);
  const [conclusionText, setConclusionText] = useState('');
  const [defenseEval, setDefenseEval] = useState<ConclusionDefenseEvaluation | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  const applyPreset = (preset: ResearchPreset) => {
    setExperimentMode('ablation');
    setHypothesis(preset.hypothesis);
    setDatasetId(preset.datasetId);
    setBaseAct(preset.baseAct);
    setBaseOpt(preset.baseOpt);
    setBaseWidth(preset.baseWidth);
    setBaseDepth(preset.baseDepth ?? 2);
    setBaseInit(preset.baseInit ?? 'xavier');
    setVarAct(preset.varAct);
    setVarOpt(preset.varOpt);
    setVarWidth(preset.varWidth);
    setVarDepth(preset.varDepth ?? 2);
    setVarInit(preset.varInit ?? 'xavier');
    setReport(null);
    setDefenseEval(null);
    setReportText(null);
  };

  const handleRunAblation = () => {
    const t0 = performance.now();
    const res = runMultiSeedAblation({
      datasetId,
      baseSeed: seed,
      seedCount,
      epochs,
      baseAct,
      baseOpt,
      baseWidth,
      baseDepth,
      baseInit,
      varAct,
      varOpt,
      varWidth,
      varDepth,
      varInit,
    });
    const dur = Math.max(0.1, performance.now() - t0);
    setReport(res);
    setDefenseEval(null);
    setReportText(null);
    const record: ExperimentRunRecord = {
      runId: `exp-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      experimentType: 'ablation',
      datasetVersion: `${datasetId}-v1 (n=88, split=75/25)`,
      architecture: `[2,${Array(baseDepth).fill(baseWidth).join(',')},1] vs [2,${Array(varDepth).fill(varWidth).join(',')},1]`,
      hyperparameters: `ep=${epochs}, N=${seedCount}, ${baseAct}/${baseOpt}/${baseInit} -> ${varAct}/${varOpt}/${varInit}`,
      seed,
      executionMode: 'BROWSER SIMULATION',
      measuredMetric: `Δ=${res.pairedDeltaAccPct >= 0 ? '+' : ''}${res.pairedDeltaAccPct.toFixed(1)}%, d=${res.cohensD.toFixed(2)}`,
      durationMs: Number(dur.toFixed(1)),
      verdict: res.verdict,
    };
    setRunRegistry((prev) => [record, ...prev].slice(0, 12));
  };

  const handleRunSequenceComparison = () => {
    const t0 = performance.now();
    const res = runSequenceArchitectureComparison({
      whh: seqWhh,
      forgetBias: seqForgetBias,
      temperature: seqTemp,
      horizons: [4, 8, 12, 16, 20],
    });
    const dur = Math.max(0.1, performance.now() - t0);
    setSeqReport(res);
    setDefenseEval(null);
    setReportText(null);
    const record: ExperimentRunRecord = {
      runId: `seq-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      experimentType: 'sequence-arch',
      datasetVersion: `synthetic-horizons-T4..20`,
      architecture: `RNN vs LSTM vs Transformer`,
      hyperparameters: `W_hh=${seqWhh.toFixed(2)}, forgetBias=${seqForgetBias.toFixed(2)}, τ=${seqTemp.toFixed(2)}`,
      seed: 1,
      executionMode: 'BROWSER SIMULATION',
      measuredMetric: `T20: RNN ${res.rnnFinalRetentionPct}% | LSTM ${res.lstmFinalRetentionPct}% | Attn ${res.attentionFinalRetentionPct}%`,
      durationMs: Number(dur.toFixed(1)),
      verdict: `Winner: ${res.summaryWinner}`,
    };
    setRunRegistry((prev) => [record, ...prev].slice(0, 12));
  };

  const activeVerdict: ResearchDossierEntry['verdict'] | null =
    experimentMode === 'ablation'
      ? report?.verdict ?? null
      : seqReport
        ? 'SUPPORTED'
        : null;

  const handleEvaluateAndPublish = () => {
    if (experimentMode === 'ablation' && !report) return;
    if (experimentMode === 'sequence-arch' && !seqReport) return;

    const evaluation = evaluateConclusionDefense({
      conclusionText,
      verdict: activeVerdict ?? 'SUPPORTED',
      confoundedWarning: experimentMode === 'ablation' ? report?.confoundedWarning : false,
    });
    setDefenseEval(evaluation);

    if (experimentMode === 'ablation' && report) {
      const lines = [
        `EXPERIMENTAL ABLATION REPORT (Dataset=${datasetId.toUpperCase()}, Seeds=${seed}..${seed + report.totalSeeds - 1} [N=${report.totalSeeds}], Epochs=${epochs})`,
        `Hypothesis: ${hypothesis}`,
        `Verdict: ${report.verdict} (Paired Δ=${report.pairedDeltaAccPct >= 0 ? '+' : ''}${report.pairedDeltaAccPct.toFixed(1)}%, Cohen's d=${report.cohensD.toFixed(2)}, Seed Wins=${report.winsCount}/${report.totalSeeds})`,
        `Baseline: ${report.baseline.name} (${baseInit}) | Params=${report.baseline.params} | Val Loss=${report.baseline.meanValLoss.toFixed(4)} | Val Acc=${(report.baseline.meanValAcc * 100).toFixed(1)}% ± ${(report.baseline.stdValAcc * 100).toFixed(1)}%`,
        ...(report.isolated
          ? [
              `Isolated Factor: ${report.isolated.name} | Params=${report.isolated.params} | Val Loss=${report.isolated.meanValLoss.toFixed(4)} | Val Acc=${(report.isolated.meanValAcc * 100).toFixed(1)}% ± ${(report.isolated.stdValAcc * 100).toFixed(1)}%`,
            ]
          : []),
        `Variant:  ${report.variant.name} (${varInit}) | Params=${report.variant.params} | Val Loss=${report.variant.meanValLoss.toFixed(4)} | Val Acc=${(report.variant.meanValAcc * 100).toFixed(1)}% ± ${(report.variant.stdValAcc * 100).toFixed(1)}%`,
        `Parameter Parity Ratio: ${report.paramRatio.toFixed(2)}×${report.confoundedWarning ? ' [CONFOUNDED CAPACITY WARNING]' : ' (Matched budget)'}`,
        ...(conclusionText.trim()
          ? [`Defended Conclusion (Rigor Score ${evaluation.score}%): ${conclusionText.trim()}`]
          : []),
      ];
      setReportText(lines.join('\n'));
      onReportGenerated?.();

      if (evaluation.passed && onSaveDossierEntry) {
        onSaveDossierEntry({
          id: `res-${Date.now()}`,
          title: `${datasetId.toUpperCase()}: ${report.baseline.name} vs ${report.variant.name}`,
          mode: 'ablation',
          hypothesis,
          experimentDesign: `${seedCount} matched seeds (${seed}..${seed + seedCount - 1}), ${epochs} epochs, parity ${report.paramRatio.toFixed(2)}×`,
          measuredSummary: `Paired Δ ${report.pairedDeltaAccPct >= 0 ? '+' : ''}${report.pairedDeltaAccPct.toFixed(1)}%, d=${report.cohensD.toFixed(2)}, wins=${report.winsCount}/${report.totalSeeds}`,
          verdict: report.verdict,
          conclusionText: conclusionText.trim(),
          defenseScore: evaluation.score,
          createdAt: new Date().toISOString().slice(0, 10),
        });
      }
    } else if (experimentMode === 'sequence-arch' && seqReport) {
      const lines = [
        `ARCHITECTURE COMPARISON REPORT (RNN vs LSTM vs Transformer Self-Attention across T=4..20)`,
        `Hypothesis: ${hypothesis}`,
        `Controls: RNN W_hh=${seqWhh.toFixed(2)}, LSTM Forget Bias=${seqForgetBias.toFixed(2)}, Attention Temp=${seqTemp.toFixed(2)}`,
        `Measured Retention at T=20: Vanilla RNN=${seqReport.rnnFinalRetentionPct}%, LSTM=${seqReport.lstmFinalRetentionPct}%, Transformer=${seqReport.attentionFinalRetentionPct}% (O(1) path)`,
        `Winning Architecture for Long Horizon: ${seqReport.summaryWinner}`,
        ...(conclusionText.trim()
          ? [`Defended Conclusion (Rigor Score ${evaluation.score}%): ${conclusionText.trim()}`]
          : []),
      ];
      setReportText(lines.join('\n'));
      onReportGenerated?.();

      if (evaluation.passed && onSaveDossierEntry) {
        onSaveDossierEntry({
          id: `res-${Date.now()}`,
          title: `Sequence Architecture Study (RNN vs LSTM vs Transformer)`,
          mode: 'architecture-comparison',
          hypothesis,
          experimentDesign: `Horizons T=4..20, W_hh=${seqWhh.toFixed(2)}, ForgetBias=${seqForgetBias.toFixed(2)}`,
          measuredSummary: `T=20 retention: RNN ${seqReport.rnnFinalRetentionPct}% vs LSTM ${seqReport.lstmFinalRetentionPct}% vs Transformer ${seqReport.attentionFinalRetentionPct}%`,
          verdict: 'SUPPORTED',
          conclusionText: conclusionText.trim(),
          defenseScore: evaluation.score,
          createdAt: new Date().toISOString().slice(0, 10),
        });
      }
    }
  };

  useEffect(() => {
    const resLayers = Array.from({ length: varDepth + 1 }, (_, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === varDepth;
      const inF = isFirst ? 2 : varWidth;
      const outF = isLast ? 1 : varWidth;
      return {
        id: `res-l${idx + 1}`,
        label: isLast ? `Output L${idx + 1}` : `Variant Hidden L${idx + 1}`,
        inFeatures: inF,
        outFeatures: outF,
        activation: isLast ? ('sigmoid' as ActivationType) : varAct,
        connections: inF * outF,
      };
    });
    const resTopo = `[2, ${Array(varDepth).fill(varWidth).join(', ')}, 1]`;

    onSnapshotChange({
      labId: 'research-lab',
      title: 'Scientific Research & Architecture Comparison Laboratory',
      selectedComponent:
        experimentMode === 'ablation'
          ? `${datasetId.toUpperCase()} Multi-Seed (${seedCount}×)`
          : `RNN vs LSTM vs Transformer (T=4..20)`,
      summaryMetrics:
        experimentMode === 'ablation' && report
          ? {
              Baseline: `${(report.baseline.meanValAcc * 100).toFixed(1)}%`,
              Variant: `${(report.variant.meanValAcc * 100).toFixed(1)}%`,
              PairedDelta: `${report.pairedDeltaAccPct >= 0 ? '+' : ''}${report.pairedDeltaAccPct.toFixed(1)}%`,
              Verdict: report.verdict,
            }
          : experimentMode === 'sequence-arch' && seqReport
            ? {
                RNN_T20: `${seqReport.rnnFinalRetentionPct}%`,
                LSTM_T20: `${seqReport.lstmFinalRetentionPct}%`,
                Attn_T20: `${seqReport.attentionFinalRetentionPct}%`,
                Winner: seqReport.summaryWinner,
              }
            : { Status: `Ready (${experimentMode})` },
      architectureLayers: resLayers,
      architectureTopology: resTopo,
    });
  }, [experimentMode, datasetId, seedCount, varDepth, varWidth, varAct, report, seqReport, onSnapshotChange]);

  const stageStep =
    defenseEval?.passed || reportText
      ? 4
      : report || seqReport
        ? 3
        : hypothesis.trim().length > 20
          ? 2
          : 1;

  return (
    <LabShell
      title="Level 15 · Scientific Research, Architecture Comparison & Defense Laboratory"
      subtitle="Formulate a falsifiable hypothesis, design controlled experiments, compare architectures, and defend conclusions using measured evidence"
      selectedComponent={
        experimentMode === 'ablation'
          ? `${datasetId.toUpperCase()} (${seedCount} seeds)`
          : 'RNN vs LSTM vs Transformer'
      }
      banner={
        <div className="space-y-3">
          {/* 4-Stage Scientific Method Stepper */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
            {[
              { step: 1, label: '1. Hypothesis' },
              { step: 2, label: '2. Experiment Design' },
              { step: 3, label: '3. Measured Evidence' },
              { step: 4, label: '4. Defend Conclusion' },
            ].map((item) => (
              <div
                key={item.step}
                className={`px-2.5 py-1.5 rounded-lg border text-center font-semibold transition-colors ${
                  stageStep >= item.step
                    ? 'border-[var(--teal)] bg-[var(--sheet)] text-[var(--teal)]'
                    : 'border-[var(--line)] text-[var(--muted)]'
                }`}
              >
                {item.label}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Experiment Mode Switcher */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setExperimentMode('ablation')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  experimentMode === 'ablation' ? 'btn-pop' : 'btn-studio'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                MLP &amp; Depth Ablation
              </button>
              <button
                type="button"
                onClick={() => {
                  setExperimentMode('sequence-arch');
                  setHypothesis(
                    'Across sequence lengths T=4..20, Transformer self-attention preserves 100% O(1) gradient paths while LSTM forget gates preserve >50% more early signal than vanilla RNN.'
                  );
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  experimentMode === 'sequence-arch' ? 'btn-pop' : 'btn-studio'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" />
                RNN vs LSTM vs Transformer
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {experimentMode === 'ablation' ? (
                <button
                  type="button"
                  onClick={handleRunAblation}
                  className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Run Controlled Ablation
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunSequenceComparison}
                  className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Run Architecture Comparison
                </button>
              )}

              {((experimentMode === 'ablation' && report) ||
                (experimentMode === 'sequence-arch' && seqReport)) && (
                <button
                  type="button"
                  onClick={handleEvaluateAndPublish}
                  className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border-[var(--emerald)] text-[var(--emerald)] whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Generate Technical Report
                </button>
              )}
            </div>
          </div>

          {experimentMode === 'ablation' && (
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {RESEARCH_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="btn-studio px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-mono text-[var(--teal)] font-semibold">
                  Open Research Questions:
                </span>
                {OPEN_RESEARCH_QUESTIONS.map((oq) => (
                  <button
                    key={oq.id}
                    type="button"
                    onClick={() => {
                      setHypothesis(oq.question);
                      setDatasetId(oq.datasetId);
                      setBaseAct(oq.baseAct);
                      setVarAct(oq.varAct);
                      setBaseOpt(oq.baseOpt);
                      setVarOpt(oq.varOpt);
                      setBaseWidth(oq.baseWidth);
                      setVarWidth(oq.varWidth);
                      setReport(null);
                      setDefenseEval(null);
                      setReportText(null);
                    }}
                    className="btn-studio px-2 py-0.5 text-[11px] border-[var(--teal)]/40 whitespace-nowrap shrink-0"
                  >
                    {oq.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      }
      visualView={
        <div className="space-y-4">
          {/* Step 1: Hypothesis */}
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Research Hypothesis (Testable Claim + Predicted Mechanism)
            </label>
            <textarea
              rows={2}
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            />
          </div>

          {experimentMode === 'ablation' ? (
            report ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs tabular-nums">
                  <div className="studio-card-inset p-3">
                    <div className="text-[var(--muted)]">Paired Δ Acc</div>
                    <div
                      className={`text-base font-bold mt-1 ${
                        report.pairedDeltaAccPct >= 5 ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {report.pairedDeltaAccPct >= 0 ? '+' : ''}
                      {report.pairedDeltaAccPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="studio-card-inset p-3">
                    <div className="text-[var(--muted)]">Effect Size (d)</div>
                    <div className="text-base font-bold text-[var(--ink)] mt-1">
                      {report.cohensD.toFixed(2)}
                    </div>
                  </div>
                  <div className="studio-card-inset p-3">
                    <div className="text-[var(--muted)]">Seed Wins</div>
                    <div className="text-base font-bold text-[var(--ink)] mt-1">
                      {report.winsCount} / {report.totalSeeds}
                    </div>
                  </div>
                  <div className="studio-card-inset p-3">
                    <div className="text-[var(--muted)]">Verdict</div>
                    <div
                      className={`text-sm font-bold mt-1.5 inline-flex items-center gap-1 ${
                        report.verdict === 'SUPPORTED' ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {report.verdict === 'SUPPORTED' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {report.verdict}
                    </div>
                  </div>
                </div>

                <svg
                  viewBox="0 0 420 165"
                  className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
                >
                  <line x1={30} y1={142} x2={405} y2={142} stroke="var(--muted)" strokeWidth={1.1} />
                  <line x1={30} y1={16} x2={30} y2={142} stroke="var(--muted)" strokeWidth={1.1} />
                  {(() => {
                    const finiteVals = [
                      ...report.baseline.maxCurve,
                      ...report.variant.maxCurve,
                      ...(report.isolated?.maxCurve ?? []),
                    ].filter((v) => Number.isFinite(v));
                    const maxL = Math.max(1.0, ...finiteVals);
                    const mapX = (i: number) =>
                      30 + (i / Math.max(1, report.baseline.meanCurve.length - 1)) * 370;
                    const mapY = (v: number) => {
                      const safeV = Number.isFinite(v) ? v : maxL;
                      return 142 - Math.min(1, Math.max(0, safeV / maxL)) * 120;
                    };

                    const bandPath = (minC: number[], maxC: number[]) => {
                      const top = maxC
                        .map((v, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(v).toFixed(1)}`)
                        .join(' ');
                      const bot = [...minC]
                        .reverse()
                        .map((v, rIdx) => {
                          const i = minC.length - 1 - rIdx;
                          return `L ${mapX(i).toFixed(1)} ${mapY(v).toFixed(1)}`;
                        })
                        .join(' ');
                      return `${top} ${bot} Z`;
                    };

                    const linePath = (c: number[]) =>
                      c
                        .map((v, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(v).toFixed(1)}`)
                        .join(' ');

                    return (
                      <>
                        {report.totalSeeds > 1 && (
                          <>
                            <path
                              d={bandPath(report.baseline.minCurve, report.baseline.maxCurve)}
                              fill="var(--amber)"
                              fillOpacity={0.12}
                            />
                            <path
                              d={bandPath(report.variant.minCurve, report.variant.maxCurve)}
                              fill="var(--teal)"
                              fillOpacity={0.14}
                            />
                          </>
                        )}
                        <path
                          d={linePath(report.baseline.meanCurve)}
                          fill="none"
                          stroke="var(--amber)"
                          strokeWidth={2}
                          strokeDasharray="4 2"
                        />
                        {report.isolated && (
                          <path
                            d={linePath(report.isolated.meanCurve)}
                            fill="none"
                            stroke="var(--violet)"
                            strokeWidth={1.8}
                            strokeDasharray="2 2"
                          />
                        )}
                        <path
                          d={linePath(report.variant.meanCurve)}
                          fill="none"
                          stroke="var(--teal)"
                          strokeWidth={2.6}
                        />
                      </>
                    );
                  })()}
                  <text x={245} y={24} style={{ fill: 'var(--amber)' }} className="text-[10px] font-mono">
                    -- Baseline Val Loss
                  </text>
                  {report.isolated && (
                    <text x={245} y={37} style={{ fill: 'var(--violet)' }} className="text-[10px] font-mono">
                      .. Single-Factor Isolation
                    </text>
                  )}
                  <text
                    x={245}
                    y={report.isolated ? 50 : 37}
                    style={{ fill: 'var(--teal)' }}
                    className="text-[10px] font-mono font-bold"
                  >
                    ── Ablation Variant
                  </text>
                </svg>

                <div
                  className={`grid grid-cols-1 gap-3 font-mono text-xs tabular-nums ${
                    report.isolated ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  {[
                    { g: report.baseline, color: 'text-[var(--amber)]' },
                    ...(report.isolated ? [{ g: report.isolated, color: 'text-[var(--violet)]' }] : []),
                    { g: report.variant, color: 'text-[var(--teal)]' },
                  ].map(({ g, color }, i) => (
                    <div key={i} className="studio-card-inset p-3.5 space-y-1">
                      <div className="font-display font-bold text-[var(--ink)]">{g.name}</div>
                      <div className="text-[var(--muted)]">
                        Params: {g.params} · Loss: {g.meanValLoss.toFixed(4)}
                      </div>
                      <div className="text-[var(--muted)]">
                        Epoch ≥85%: {g.convergenceEpoch ?? '—'}
                      </div>
                      <div className={`font-bold ${color}`}>
                        Acc: {(g.meanValAcc * 100).toFixed(1)}% ± {(g.stdValAcc * 100).toFixed(1)}%
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--line-strong)] rounded-xl">
                Select a preset or configure Baseline and Ablation architecture parameters on the right, then click &quot;Run Controlled Ablation&quot; to execute multi-seed paired training runs.
              </div>
            )
          ) : seqReport ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs tabular-nums">
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">RNN Retention (T=20)</div>
                  <div className="text-base font-bold text-[var(--amber)] mt-1">
                    {seqReport.rnnFinalRetentionPct}%
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">LSTM Retention (T=20)</div>
                  <div className="text-base font-bold text-[var(--teal)] mt-1">
                    {seqReport.lstmFinalRetentionPct}%
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Transformer (T=20)</div>
                  <div className="text-base font-bold text-[var(--emerald)] mt-1">
                    {seqReport.attentionFinalRetentionPct}%
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Best Long-Range</div>
                  <div className="text-base font-bold text-[var(--ink)] mt-1">
                    {seqReport.summaryWinner}
                  </div>
                </div>
              </div>

              {/* Sequence Horizon Retention Comparison Table */}
              <div className="studio-card-inset overflow-x-auto">
                <table className="w-full text-left font-mono text-xs tabular-nums">
                  <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                    <tr>
                      <th className="px-3 py-2">Horizon T</th>
                      <th className="px-3 py-2">Vanilla RNN</th>
                      <th className="px-3 py-2">LSTM Highway</th>
                      <th className="px-3 py-2">Transformer</th>
                      <th className="px-3 py-2">Max Path (RNN vs Attn)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {seqReport.points.map((pt) => (
                      <tr key={pt.horizon}>
                        <td className="px-3 py-2 font-bold text-[var(--ink)]">T={pt.horizon}</td>
                        <td className="px-3 py-2 text-[var(--amber)]">{pt.rnnRetentionPct}%</td>
                        <td className="px-3 py-2 text-[var(--teal)]">{pt.lstmRetentionPct}%</td>
                        <td className="px-3 py-2 text-[var(--emerald)] font-bold">
                          {pt.attentionRetentionPct}%
                        </td>
                        <td className="px-3 py-2 text-[var(--muted)]">
                          O({pt.rnnPathLength}) vs O({pt.attentionPathLength})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--line-strong)] rounded-xl">
              Configure RNN recurrent scale, LSTM forget bias, and Attention temperature on the right, then click &quot;Run Architecture Comparison&quot; to measure retention across T=4..20 steps.
            </div>
          )}

          {/* Step 4: Conclusion Defense Studio */}
          {((experimentMode === 'ablation' && report) ||
            (experimentMode === 'sequence-arch' && seqReport)) && (
            <div className="studio-card-inset p-4 space-y-3 border-[var(--teal)]/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-display font-bold text-[var(--ink)]">
                  <ShieldCheck className="w-4 h-4 text-[var(--teal)]" />
                  Step 4 · Defend Conclusion Using Measured Evidence
                </div>
                {defenseEval && (
                  <span
                    className={`font-mono text-xs font-bold ${
                      defenseEval.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                    }`}
                  >
                    Defense Rigor: {defenseEval.score}% {defenseEval.passed ? '(Verified)' : '(Needs Revision)'}
                  </span>
                )}
              </div>

              <textarea
                rows={3}
                value={conclusionText}
                onChange={(e) => setConclusionText(e.target.value)}
                placeholder="State whether the evidence supports, refutes, or confounds the hypothesis. Cite specific measured numbers (e.g. Δ acc, Cohen's d, parameter ratio, retention %) and explain the underlying mechanism..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--muted)]">
                  Tip: Include concrete numbers, mechanistic reasoning, and parameter parity check.
                </span>
                <button
                  type="button"
                  onClick={handleEvaluateAndPublish}
                  className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Defend &amp; Publish to Research Dossier
                </button>
              </div>

              {defenseEval && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--line)]">
                  {defenseEval.checklist.map((item) => (
                    <div key={item.criterion} className="p-2 rounded-lg bg-[var(--paper)] border border-[var(--line)] text-xs space-y-0.5">
                      <div
                        className={`font-semibold inline-flex items-center gap-1 ${
                          item.met ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                        }`}
                      >
                        {item.met ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {item.criterion}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">{item.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {reportText && (
            <div className="studio-card-inset p-3.5 space-y-2 border-[var(--emerald)]/50">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[var(--emerald)]">
                  Empirical Technical Report
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
                        const blob = new Blob([reportText], { type: 'text/markdown' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `nna-research-report-${Date.now()}.md`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }
                    }}
                    className="btn-studio inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    Export .md
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        navigator.clipboard.writeText(reportText).catch(() => {});
                      }
                      setCopiedReport(true);
                      window.setTimeout(() => setCopiedReport(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
                  >
                    {copiedReport ? (
                      <Check className="w-3 h-3 text-[var(--emerald)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedReport ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <pre className="font-mono text-xs whitespace-pre-wrap leading-relaxed text-[var(--ink-2)]">
                {reportText}
              </pre>
            </div>
          )}

          {runRegistry.length > 0 && (
            <div className="studio-card p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  Reproducible Experiment Run Registry ({runRegistry.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(JSON.stringify(runRegistry, null, 2)).catch(() => {});
                    }
                    setCopiedRegistry(true);
                    window.setTimeout(() => setCopiedRegistry(false), 1500);
                  }}
                  className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono"
                >
                  {copiedRegistry ? <Check className="w-3 h-3 text-[var(--emerald)]" /> : <Copy className="w-3 h-3" />}
                  {copiedRegistry ? 'Copied JSON Registry' : 'Export Registry JSON'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                    <tr>
                      <th className="py-1.5 pr-2">Run</th>
                      <th className="py-1.5 pr-2">Dataset / Seed</th>
                      <th className="py-1.5 pr-2">Config</th>
                      <th className="py-1.5 pr-2">Measured</th>
                      <th className="py-1.5">Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
                    {runRegistry.map((r) => (
                      <tr key={r.runId}>
                        <td className="py-1.5 pr-2 text-[var(--ink)]">{r.runId} ({r.durationMs}ms)</td>
                        <td className="py-1.5 pr-2">{r.datasetVersion} · s={r.seed}</td>
                        <td className="py-1.5 pr-2">{r.architecture}</td>
                        <td className="py-1.5 pr-2 text-[var(--teal)]">{r.measuredMetric}</td>
                        <td className="py-1.5 font-bold">{r.verdict}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {savedDossier.length > 0 && (
            <div className="studio-card p-4 space-y-2.5">
              <div className="text-xs font-display font-bold text-[var(--ink)]">
                Published Research Dossier ({savedDossier.length})
              </div>
              <div className="space-y-2">
                {savedDossier.slice(0, 4).map((entry) => (
                  <div key={entry.id} className="studio-card-inset p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink)]">{entry.title}</span>
                      <span className="font-mono text-[11px] text-[var(--emerald)]">
                        {entry.verdict} · Rigor {entry.defenseScore}%
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--teal)]">{entry.measuredSummary}</div>
                    <p className="text-[var(--ink-2)] leading-relaxed">{entry.conclusionText}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="studio-card p-4 space-y-2.5">
            <ExperimentTrackerPanel />
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          {experimentMode === 'ablation' ? (
            <>
              <div className="text-[var(--ink)] font-semibold">
                Δ_acc = (1/N) Σ [Acc(Variant | s_k) − Acc(Baseline | s_k)]
              </div>
              {report && (
                <>
                  <div>
                    Measured Δ_acc ={' '}
                    <strong className="text-[var(--teal)]">
                      {report.pairedDeltaAccPct >= 0 ? '+' : ''}
                      {report.pairedDeltaAccPct.toFixed(2)}%
                    </strong>{' '}
                    · Cohen&apos;s d = {report.cohensD.toFixed(2)}
                  </div>
                  <div>
                    Parameter Parity Ratio = {report.paramRatio.toFixed(2)}×{' '}
                    {report.confoundedWarning ? '(Confounded budget > 1.35×)' : '(Controlled parity)'}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="text-[var(--ink)] font-semibold">
                Long-Range Gradient Path Decay Across Horizon T
              </div>
              <div>Vanilla RNN: |∂h_T/∂h_0| ∝ Π |W_hh · (1 − h_t²)| (Exponential Decay O(T))</div>
              <div>LSTM Highway: |∂C_T/∂C_0| ≈ Π f_t (Additive Highway mitigates tanh squashing)</div>
              <div>Transformer Attention: Path(q_T, k_0) = O(1) direct dot-product regardless of T</div>
            </>
          )}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
          {experimentMode === 'ablation' ? (
            <>
              <div>
                Shared Controls: Dataset={datasetId}, Seeds={seed}..{seed + seedCount - 1}, Epochs={epochs}, L2=0.001
              </div>
              <div>
                Baseline: [2, {Array(baseDepth).fill(baseWidth).join(', ')}, 1] ({baseAct}, {baseOpt}, {baseInit})
              </div>
              <div>
                Variant: [2, {Array(varDepth).fill(varWidth).join(', ')}, 1] ({varAct}, {varOpt}, {varInit})
              </div>
            </>
          ) : (
            <>
              <div>Sequence Architecture Benchmark: Horizons T ∈ [4, 8, 12, 16, 20]</div>
              <div>Controls: W_hh={seqWhh.toFixed(2)}, ForgetBias={seqForgetBias.toFixed(2)}, Attention Temp={seqTemp.toFixed(2)}</div>
            </>
          )}
        </div>
      }
      controls={
        experimentMode === 'ablation' ? (
          <div className="space-y-3.5 text-xs">
            <div>
              <label className="block font-medium text-[var(--ink-2)] mb-1">Dataset</label>
              <select
                value={datasetId}
                onChange={(e) => setDatasetId(e.target.value as DatasetId)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                <option value="circle">Concentric Circle</option>
                <option value="moons">Two Moons</option>
                <option value="spiral">Intertwined Spiral</option>
                <option value="xor">XOR Quadrants</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
              <div>
                <label className="block font-sans font-medium text-[var(--ink-2)] mb-1">
                  Base Seed
                </label>
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block font-sans font-medium text-[var(--ink-2)] mb-1">
                  Seeds (N)
                </label>
                <select
                  value={seedCount}
                  onChange={(e) => setSeedCount(parseInt(e.target.value, 10) || 3)}
                  className="w-full px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value={1}>1</option>
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                </select>
              </div>
              <div>
                <label className="block font-sans font-medium text-[var(--ink-2)] mb-1">Epochs</label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={epochs}
                  onChange={(e) =>
                    setEpochs(Math.max(10, Math.min(80, parseInt(e.target.value, 10) || 30)))
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--line)] space-y-2">
              <div className="font-display font-bold text-[var(--amber)]">Baseline Architecture</div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={baseAct}
                  onChange={(e) => setBaseAct(e.target.value as ActivationType)}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="sigmoid">Sigmoid</option>
                  <option value="tanh">Tanh</option>
                  <option value="relu">ReLU</option>
                </select>
                <select
                  value={baseOpt}
                  onChange={(e) => setBaseOpt(e.target.value as 'sgd' | 'adam')}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="sgd">SGD</option>
                  <option value="adam">Adam</option>
                </select>
                <select
                  value={baseInit}
                  onChange={(e) => setBaseInit(e.target.value as 'xavier' | 'he')}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="xavier">Xavier</option>
                  <option value="he">He</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                <div>
                  <label className="block font-sans text-[11px] text-[var(--muted)] mb-0.5">Width</label>
                  <input
                    type="number"
                    min={2}
                    max={14}
                    value={baseWidth}
                    onChange={(e) =>
                      setBaseWidth(Math.max(2, Math.min(14, parseInt(e.target.value, 10) || 4)))
                    }
                    className="w-full px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block font-sans text-[11px] text-[var(--muted)] mb-0.5">Hidden Layers</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={baseDepth}
                    onChange={(e) =>
                      setBaseDepth(Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 2)))
                    }
                    className="w-full px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--line)] space-y-2">
              <div className="font-display font-bold text-[var(--teal)]">
                Ablation Variant Architecture
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={varAct}
                  onChange={(e) => setVarAct(e.target.value as ActivationType)}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="tanh">Tanh</option>
                  <option value="relu">ReLU</option>
                  <option value="gelu">GELU</option>
                  <option value="sigmoid">Sigmoid</option>
                </select>
                <select
                  value={varOpt}
                  onChange={(e) => setVarOpt(e.target.value as 'sgd' | 'adam')}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="adam">Adam</option>
                  <option value="sgd">SGD</option>
                </select>
                <select
                  value={varInit}
                  onChange={(e) => setVarInit(e.target.value as 'xavier' | 'he')}
                  className="px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="xavier">Xavier</option>
                  <option value="he">He</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                <div>
                  <label className="block font-sans text-[11px] text-[var(--muted)] mb-0.5">Width</label>
                  <input
                    type="number"
                    min={2}
                    max={14}
                    value={varWidth}
                    onChange={(e) =>
                      setVarWidth(Math.max(2, Math.min(14, parseInt(e.target.value, 10) || 4)))
                    }
                    className="w-full px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block font-sans text-[11px] text-[var(--muted)] mb-0.5">Hidden Layers</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={varDepth}
                    onChange={(e) =>
                      setVarDepth(Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 2)))
                    }
                    className="w-full px-2 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5 text-xs">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Sequence Comparison Controls
            </div>
            <SliderRow
              label="RNN Recurrent Weight W_hh"
              value={seqWhh}
              min={0.3}
              max={1.3}
              step={0.05}
              onChange={setSeqWhh}
            />
            <SliderRow
              label="LSTM Forget Gate Bias"
              value={seqForgetBias}
              min={0.0}
              max={3.0}
              step={0.1}
              onChange={setSeqForgetBias}
            />
            <SliderRow
              label="Attention Softmax Temp τ"
              value={seqTemp}
              min={0.4}
              max={2.0}
              step={0.1}
              onChange={setSeqTemp}
            />
          </div>
        )
      }
    />
  );
};
