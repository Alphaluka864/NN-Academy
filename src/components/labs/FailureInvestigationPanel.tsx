import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  SearchCheck,
  AlertTriangle,
  Sliders,
} from 'lucide-react';
import {
  DataPipelineFix,
  FAILURE_SCENARIOS,
  FailureEpochPoint,
  FailureInterventionConfig,
  FailureInterventionResult,
  FailureInvestigationReport,
  FailureScenarioId,
  runCustomFailureIntervention,
} from '../../engine/failureDiagnostics';
import { ActivationType } from '../../types/academy';
import { InitStrategy } from '../../engine/mlp';

interface FailureInvestigationPanelProps {
  report: FailureInvestigationReport;
  selectedScenarioId: FailureScenarioId;
  onValidatedDiagnosis?: () => void;
  onInterventionPassed?: () => void;
}

type EvidenceTab = 'dynamics' | 'layers' | 'data-audit';

export const FailureInvestigationPanel: React.FC<FailureInvestigationPanelProps> = ({
  report,
  selectedScenarioId,
  onValidatedDiagnosis,
  onInterventionPassed,
}) => {
  const [blindMode, setBlindMode] = useState(true);
  const [evidenceTab, setEvidenceTab] = useState<EvidenceTab>('dynamics');

  // Step 2: Learner diagnosis state (reset when scenario changes via parent key or effect)
  const [guessedScenarioId, setGuessedScenarioId] = useState<FailureScenarioId | ''>('');
  const [selectedClueIdx, setSelectedClueIdx] = useState<number | null>(null);
  const [diagnosisResult, setDiagnosisResult] = useState<{
    checked: boolean;
    causeCorrect: boolean;
    clueCorrect: boolean;
    feedback: string;
  } | null>(null);

  // Step 3: Interactive intervention controls
  const [config, setConfig] = useState<FailureInterventionConfig>({
    learningRate: 0.08,
    optimizer: 'sgd',
    activation: 'tanh',
    initStrategy: 'xavier',
    l2Decay: 0,
    gradClip: 5,
    pipelineFix: 'none',
  });
  const [interventionResult, setInterventionResult] = useState<FailureInterventionResult | null>(
    null
  );

  const scenario = report.scenario;
  const isDiagnosed = Boolean(diagnosisResult?.causeCorrect && diagnosisResult?.clueCorrect);
  const isUnlocked = isDiagnosed || !blindMode;

  const activeCurve: FailureEpochPoint[] = interventionResult?.epochCurve ?? report.failureEpochCurve;
  const baselineCurve: FailureEpochPoint[] = report.failureEpochCurve;

  const handleSubmitDiagnosis = () => {
    if (!guessedScenarioId || selectedClueIdx === null) {
      setDiagnosisResult({
        checked: true,
        causeCorrect: false,
        clueCorrect: false,
        feedback: 'Select both a root-cause mechanism and the supporting evidence signal first.',
      });
      return;
    }

    const causeCorrect = guessedScenarioId === selectedScenarioId;
    const clueCorrect = scenario.correctClueIndices.includes(selectedClueIdx);

    if (causeCorrect && clueCorrect) {
      setDiagnosisResult({
        checked: true,
        causeCorrect: true,
        clueCorrect: true,
        feedback: `Diagnosis confirmed: ${scenario.shortLabel}. ${scenario.underlyingCause}`,
      });
      onValidatedDiagnosis?.();
      return;
    }

    const guessedMeta = FAILURE_SCENARIOS.find((s) => s.id === guessedScenarioId);
    const l1 = report.failureLayerTelemetry[0];
    const lastL = report.failureLayerTelemetry[report.failureLayerTelemetry.length - 1];
    const audit = report.failureDataAudit;
    const genGap = report.failure.valLoss - report.failure.trainLoss;

    let mismatchDetail = '';
    if (!causeCorrect && guessedMeta) {
      mismatchDetail = `You proposed "${guessedMeta.shortLabel}", but inspect the actual telemetry: Train Loss=${report.failure.trainLoss.toFixed(3)}, Val Loss=${report.failure.valLoss.toFixed(3)} (gap ${genGap >= 0 ? '+' : ''}${genGap.toFixed(3)}), L1 ‖∇W₁‖=${l1?.weightGradNorm.toFixed(5) ?? '—'} vs Out ‖∇W‖=${lastL?.weightGradNorm.toFixed(5) ?? '—'}, Minority Recall=${(audit.minorityRecall * 100).toFixed(0)}%, Mean Shift ‖Δμ‖=${audit.meanShiftNorm}. `;
    }
    if (!clueCorrect) {
      mismatchDetail +=
        'Your selected evidence clue does not match the primary anomaly in the three telemetry tabs.';
    }

    setDiagnosisResult({
      checked: true,
      causeCorrect,
      clueCorrect,
      feedback: mismatchDetail,
    });
  };

  const handleRunIntervention = () => {
    const res = runCustomFailureIntervention(selectedScenarioId, config);
    setInterventionResult(res);
    if (res.passed) {
      onInterventionPassed?.();
    }
  };

  const handleLoadVerifiedFix = () => {
    const suggested = scenario.defaultFixSuggestion;
    setConfig(suggested);
    const res = runCustomFailureIntervention(selectedScenarioId, suggested);
    setInterventionResult(res);
    if (res.passed) {
      onInterventionPassed?.();
    }
  };

  // Loss SVG scaling
  const lossChart = useMemo(() => {
    const pts = baselineCurve;
    if (pts.length < 2) return null;
    const maxL = Math.max(
      1.2,
      ...pts.map((p) => Math.max(p.trainLoss, p.valLoss)),
      ...(interventionResult ? interventionResult.epochCurve.map((p) => p.valLoss) : [0])
    );
    const mapX = (i: number, total: number) => 30 + (i / Math.max(1, total - 1)) * 390;
    const mapY = (v: number) => 156 - Math.min(1, Math.max(0, v) / maxL) * 136;

    const failTrain = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i, pts.length).toFixed(1)} ${mapY(p.trainLoss).toFixed(1)}`)
      .join(' ');
    const failVal = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i, pts.length).toFixed(1)} ${mapY(p.valLoss).toFixed(1)}`)
      .join(' ');
    const intVal = interventionResult
      ? interventionResult.epochCurve
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'} ${mapX(i, interventionResult.epochCurve.length).toFixed(1)} ${mapY(p.valLoss).toFixed(1)}`
          )
          .join(' ')
      : null;

    const maxG = Math.max(
      0.05,
      ...pts.map((p) => p.gradNorm),
      ...pts.map((p) => p.stepDeltaNorm)
    );
    const mapGY = (v: number) => 156 - Math.min(1, Math.max(0, v) / maxG) * 136;
    const gradPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i, pts.length).toFixed(1)} ${mapGY(p.gradNorm).toFixed(1)}`)
      .join(' ');
    const deltaPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i, pts.length).toFixed(1)} ${mapGY(p.stepDeltaNorm).toFixed(1)}`)
      .join(' ');

    return { failTrain, failVal, intVal, gradPath, deltaPath, maxL, maxG };
  }, [baselineCurve, interventionResult]);

  const sampleEpochs = useMemo(() => {
    if (activeCurve.length === 0) return [];
    const last = activeCurve.length - 1;
    const indices = Array.from(
      new Set([0, Math.max(1, Math.floor(last * 0.25)), Math.max(1, Math.floor(last * 0.5)), Math.max(1, Math.floor(last * 0.75)), last])
    ).filter((i) => i < activeCurve.length);
    return indices.map((i) => activeCurve[i]);
  }, [activeCurve]);

  const displayedLayerTelemetry = interventionResult?.layerTelemetry ?? report.failureLayerTelemetry;
  const displayedAudit = interventionResult?.dataAudit ?? report.failureDataAudit;
  const maxLayerGrad = Math.max(
    0.001,
    ...displayedLayerTelemetry.map((l) => l.weightGradNorm)
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Step 1: Incident Brief (No Spoiled Answer Label!) */}
      <div className="studio-card-inset p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-display text-sm font-bold text-[var(--ink)]">
              {isUnlocked ? scenario.title : scenario.blindCaseLabel}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-0.5">
              {isUnlocked
                ? `${scenario.category} · Investigate: ${scenario.investigateQuestion}`
                : 'Blind Forensic Case · Inspect the raw telemetry below before naming the failure'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBlindMode((b) => !b)}
            className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            {blindMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {blindMode ? 'Reveal Case Title' : 'Enable Blind Mode'}
          </button>
        </div>

        <p className="text-[var(--ink-2)] leading-relaxed">
          <strong>Incident Symptom Report:</strong> {scenario.incidentBrief}
        </p>

        {/* Raw Headline Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 font-mono tabular-nums">
          <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
            <div className="text-[10px] font-sans text-[var(--muted)]">Train / Val Loss</div>
            <div className="text-sm font-bold text-[var(--ink)] mt-0.5">
              {report.failure.trainLoss.toFixed(3)} / {report.failure.valLoss.toFixed(3)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
            <div className="text-[10px] font-sans text-[var(--muted)]">Train / Val Acc</div>
            <div className="text-sm font-bold text-[var(--teal)] mt-0.5">
              {(report.failure.trainAcc * 100).toFixed(1)}% / {(report.failure.valAcc * 100).toFixed(1)}%
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
            <div className="text-[10px] font-sans text-[var(--muted)]">L1 vs Out ‖∇W‖</div>
            <div className="text-sm font-bold text-[var(--violet)] mt-0.5">
              {(report.failureLayerTelemetry[0]?.weightGradNorm ?? 0).toFixed(4)} /{' '}
              {(
                report.failureLayerTelemetry[report.failureLayerTelemetry.length - 1]
                  ?.weightGradNorm ?? 0
              ).toFixed(4)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
            <div className="text-[10px] font-sans text-[var(--muted)]">Audit: Min Rec / Shift</div>
            <div className="text-sm font-bold text-[var(--amber)] mt-0.5">
              {(report.failureDataAudit.minorityRecall * 100).toFixed(0)}% / Δ{report.failureDataAudit.meanShiftNorm}
            </div>
          </div>
        </div>
      </div>

      {/* Raw Evidence Telemetry Tabs */}
      <div className="studio-card-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
          <span className="font-display font-bold text-[var(--ink)]">
            Step 1 · Raw Experimental Evidence
          </span>
          <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
            {(
              [
                { id: 'dynamics', label: 'Loss & Step Dynamics' },
                { id: 'layers', label: 'Layer Gradients & Weights' },
                { id: 'data-audit', label: 'Data, Confusion & Drift' },
              ] as { id: EvidenceTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEvidenceTab(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  evidenceTab === tab.id
                    ? 'bg-[var(--pop-bg)] text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {evidenceTab === 'dynamics' && lossChart && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--muted)] mb-1">
                  <span>Loss Curves (max {lossChart.maxL.toFixed(2)})</span>
                  <span>
                    <span className="text-[var(--teal)]">── Train</span> ·{' '}
                    <span className="text-[var(--amber)]">-- Incident Val</span>
                    {lossChart.intVal && (
                      <>
                        {' '}
                        · <span className="text-[var(--emerald)]">── Your Fix Val</span>
                      </>
                    )}
                  </span>
                </div>
                <svg viewBox="0 0 440 175" className="w-full">
                  <line x1={30} y1={156} x2={420} y2={156} stroke="var(--line-strong)" strokeWidth={1} />
                  <line x1={30} y1={20} x2={30} y2={156} stroke="var(--line-strong)" strokeWidth={1} />
                  <path d={lossChart.failTrain} fill="none" stroke="var(--teal)" strokeWidth={2.2} />
                  <path
                    d={lossChart.failVal}
                    fill="none"
                    stroke="var(--amber)"
                    strokeWidth={2.2}
                    strokeDasharray="4 2"
                  />
                  {lossChart.intVal && (
                    <path d={lossChart.intVal} fill="none" stroke="var(--emerald)" strokeWidth={2.3} />
                  )}
                </svg>
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)]">
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--muted)] mb-1">
                  <span>Gradient &amp; Step Update Norms (max {lossChart.maxG.toFixed(3)})</span>
                  <span>
                    <span className="text-[var(--violet)]">── ‖∇W‖</span> ·{' '}
                    <span className="text-[var(--ink-2)]">-- Step ‖ΔW‖</span>
                  </span>
                </div>
                <svg viewBox="0 0 440 175" className="w-full">
                  <line x1={30} y1={156} x2={420} y2={156} stroke="var(--line-strong)" strokeWidth={1} />
                  <line x1={30} y1={20} x2={30} y2={156} stroke="var(--line-strong)" strokeWidth={1} />
                  <path d={lossChart.gradPath} fill="none" stroke="var(--violet)" strokeWidth={2.1} />
                  <path
                    d={lossChart.deltaPath}
                    fill="none"
                    stroke="var(--ink-2)"
                    strokeWidth={1.8}
                    strokeDasharray="3 3"
                  />
                </svg>
              </div>
            </div>

            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="bg-[var(--paper-2)] text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="px-2.5 py-1.5 font-sans font-semibold">Epoch</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Train Loss</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Val Loss</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Train Acc</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Val Acc</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">‖∇W‖₂</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Step ‖ΔW‖₂</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">‖W‖₂</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)] bg-[var(--sheet)]">
                  {sampleEpochs.map((pt) => (
                    <tr key={pt.epoch}>
                      <td className="px-2.5 py-1.5 font-bold text-[var(--ink)]">{pt.epoch}</td>
                      <td className="px-2.5 py-1.5 text-right text-[var(--teal)]">{pt.trainLoss.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5 text-right text-[var(--amber)]">{pt.valLoss.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5 text-right">{(pt.trainAcc * 100).toFixed(1)}%</td>
                      <td className="px-2.5 py-1.5 text-right">{(pt.valAcc * 100).toFixed(1)}%</td>
                      <td className="px-2.5 py-1.5 text-right text-[var(--violet)]">{pt.gradNorm.toFixed(5)}</td>
                      <td className="px-2.5 py-1.5 text-right">{pt.stepDeltaNorm.toFixed(5)}</td>
                      <td className="px-2.5 py-1.5 text-right">{pt.weightNorm.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {evidenceTab === 'layers' && (
          <div className="space-y-3">
            <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="bg-[var(--paper-2)] text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="px-2.5 py-1.5 font-sans font-semibold">Layer</th>
                    <th className="px-2.5 py-1.5 font-sans font-semibold">Act</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">‖∇W‖₂</th>
                    <th className="px-2.5 py-1.5 font-sans font-semibold w-28">Relative Flow</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">mean |f&apos;(z)|</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">σ(W)</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Sat %</th>
                    <th className="px-2.5 py-1.5 text-right font-sans font-semibold">Symmetry %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)] bg-[var(--sheet)]">
                  {displayedLayerTelemetry.map((layer) => {
                    const barPct = Math.max(
                      3,
                      Math.min(100, Math.round((layer.weightGradNorm / maxLayerGrad) * 100))
                    );
                    return (
                      <tr key={layer.layerIndex}>
                        <td className="px-2.5 py-1.5 font-bold text-[var(--ink)]">
                          {layer.label} ({layer.inSize}→{layer.outSize})
                        </td>
                        <td className="px-2.5 py-1.5 text-[var(--ink-2)]">{layer.activation}</td>
                        <td className="px-2.5 py-1.5 text-right text-[var(--violet)]">
                          {layer.weightGradNorm.toFixed(5)}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <div className="w-full h-2 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--teal)]"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{layer.meanLocalDeriv.toFixed(4)}</td>
                        <td className="px-2.5 py-1.5 text-right">{layer.weightStd.toFixed(4)}</td>
                        <td className="px-2.5 py-1.5 text-right text-[var(--amber)]">
                          {layer.saturationPct.toFixed(1)}%
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{layer.symmetryScorePct.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {evidenceTab === 'data-audit' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px] tabular-nums">
            <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-2">
              <div className="font-sans font-bold text-[var(--ink)]">
                Confusion Matrix &amp; Class Recall (Eval n={displayedAudit.evalSamples})
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-center">
                <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                  <div className="text-[10px] text-[var(--muted)]">True Positive (TP)</div>
                  <div className="text-sm font-bold text-[var(--emerald)]">
                    {displayedAudit.confusionMatrix.tp}
                  </div>
                </div>
                <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                  <div className="text-[10px] text-[var(--muted)]">False Positive (FP)</div>
                  <div className="text-sm font-bold text-[var(--amber)]">
                    {displayedAudit.confusionMatrix.fp}
                  </div>
                </div>
                <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                  <div className="text-[10px] text-[var(--muted)]">False Negative (FN)</div>
                  <div className="text-sm font-bold text-[var(--amber)]">
                    {displayedAudit.confusionMatrix.fn}
                  </div>
                </div>
                <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)]">
                  <div className="text-[10px] text-[var(--muted)]">True Negative (TN)</div>
                  <div className="text-sm font-bold text-[var(--teal)]">
                    {displayedAudit.confusionMatrix.tn}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap justify-between text-[var(--ink-2)] pt-1">
                <span>Pos Rate: {displayedAudit.positiveRatePct}%</span>
                <span>Min Recall: {(displayedAudit.minorityRecall * 100).toFixed(0)}%</span>
                <span>F1: {displayedAudit.f1Score.toFixed(3)}</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-2">
              <div className="font-sans font-bold text-[var(--ink)]">
                Feature Correlation &amp; Covariate Shift Audit
              </div>
              <div className="space-y-1 text-[var(--ink-2)]">
                <div>
                  Dev Eval Acc: <strong>{(displayedAudit.devEvalAcc * 100).toFixed(1)}%</strong> · Clean Prod Acc:{' '}
                  <strong>{(displayedAudit.cleanProdAcc * 100).toFixed(1)}%</strong>
                </div>
                <div>
                  Train Mean μ_train = [{displayedAudit.trainMean[0]}, {displayedAudit.trainMean[1]}]
                </div>
                <div>
                  Eval Mean μ_eval = [{displayedAudit.evalMean[0]}, {displayedAudit.evalMean[1]}] · ‖Δμ‖ ={' '}
                  <strong className="text-[var(--amber)]">{displayedAudit.meanShiftNorm}</strong>
                </div>
              </div>
              <div className="pt-1 border-t border-[var(--line)] space-y-1">
                {displayedAudit.featureCorrelations.map((fc) => (
                  <div key={fc.feature} className="flex justify-between">
                    <span className="text-[var(--ink)] font-bold">Corr({fc.feature}, y)</span>
                    <span>
                      Dev r = {fc.devCorrWithY.toFixed(3)} · Clean r = {fc.cleanCorrWithY.toFixed(3)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Determine Root Cause & Cite Evidence */}
      <div className="studio-card-inset p-4 space-y-3">
        <div className="flex items-center gap-2 font-display font-bold text-[var(--ink)]">
          <SearchCheck className="w-4 h-4 text-[var(--teal)]" />
          <span>Step 2 · Determine Cause From Evidence</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-2)] mb-1">
              1. Identify Primary Root Cause
            </label>
            <select
              aria-label="Primary root cause diagnosis"
              value={guessedScenarioId}
              onChange={(e) => {
                setGuessedScenarioId(e.target.value as FailureScenarioId | '');
                setDiagnosisResult(null);
              }}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              <option value="">Select diagnosed failure mechanism...</option>
              {FAILURE_SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.shortLabel} ({sc.investigateQuestion})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-2)] mb-1">
              2. Cite Supporting Telemetry Signal
            </label>
            <select
              aria-label="Supporting telemetry clue"
              value={selectedClueIdx === null ? '' : String(selectedClueIdx)}
              onChange={(e) => {
                setSelectedClueIdx(e.target.value === '' ? null : Number(e.target.value));
                setDiagnosisResult(null);
              }}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              <option value="">Select observed evidence from telemetry...</option>
              {scenario.evidenceClues.map((clue, idx) => (
                <option key={idx} value={idx}>
                  {clue}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSubmitDiagnosis}
            className="btn-pop px-3.5 py-1.5 text-xs font-semibold"
          >
            Verify Diagnosis
          </button>
          {diagnosisResult && (
            <span
              className={`text-xs font-semibold ${
                diagnosisResult.causeCorrect && diagnosisResult.clueCorrect
                  ? 'text-[var(--emerald)]'
                  : 'text-[var(--amber)]'
              }`}
            >
              {diagnosisResult.causeCorrect && diagnosisResult.clueCorrect ? '● ' : '▲ '}
              {diagnosisResult.feedback}
            </span>
          )}
        </div>
      </div>

      {/* Step 3: Interactive Intervention & Verification Sandbox */}
      <div className="studio-card-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display font-bold text-[var(--ink)]">
            <Sliders className="w-4 h-4 text-[var(--violet)]" />
            <span>Step 3 · Test Engineering Intervention</span>
          </div>
          <button
            type="button"
            onClick={handleLoadVerifiedFix}
            className="btn-studio px-2.5 py-1 text-[11px] font-semibold"
          >
            Test Reference Cure
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Optimizer
            </label>
            <select
              value={config.optimizer}
              onChange={(e) =>
                setConfig((c) => ({ ...c, optimizer: e.target.value as 'sgd' | 'momentum' | 'adam' }))
              }
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)]"
            >
              <option value="sgd">SGD</option>
              <option value="momentum">Momentum</option>
              <option value="adam">Adam</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Learning Rate η
            </label>
            <select
              value={config.learningRate}
              onChange={(e) => setConfig((c) => ({ ...c, learningRate: Number(e.target.value) }))}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono"
            >
              {[0.0008, 0.01, 0.06, 0.08, 0.14, 1.6, 2.6].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Activation
            </label>
            <select
              value={config.activation}
              onChange={(e) =>
                setConfig((c) => ({ ...c, activation: e.target.value as ActivationType }))
              }
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)]"
            >
              <option value="tanh">Tanh</option>
              <option value="leaky_relu">Leaky ReLU</option>
              <option value="relu">ReLU</option>
              <option value="sigmoid">Sigmoid</option>
              <option value="linear">Linear</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Init Strategy
            </label>
            <select
              value={config.initStrategy}
              onChange={(e) =>
                setConfig((c) => ({ ...c, initStrategy: e.target.value as InitStrategy }))
              }
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)]"
            >
              <option value="xavier">Xavier</option>
              <option value="he">He</option>
              <option value="zeros">Zeros</option>
              <option value="large">Large (σ=3.5)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              L2 Decay λ
            </label>
            <select
              value={config.l2Decay}
              onChange={(e) => setConfig((c) => ({ ...c, l2Decay: Number(e.target.value) }))}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono"
            >
              {[0, 0.001, 0.005, 0.012, 0.02].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Grad Clip
            </label>
            <select
              value={config.gradClip}
              onChange={(e) => setConfig((c) => ({ ...c, gradClip: Number(e.target.value) }))}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] font-mono"
            >
              {[1.0, 2.0, 5.0, 50, 500].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2">
            <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">
              Data Pipeline Intervention
            </label>
            <select
              value={config.pipelineFix}
              onChange={(e) =>
                setConfig((c) => ({ ...c, pipelineFix: e.target.value as DataPipelineFix }))
              }
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)]"
            >
              <option value="none">None (Raw Pipeline)</option>
              <option value="remove-leakage">Remove Leaked Target Proxy</option>
              <option value="balance-minority">Resample / Balance Minority Class</option>
              <option value="recenter-inputs">Standardize / Re-Center Shifted Inputs</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunIntervention}
          className="btn-pop inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
        >
          <FlaskConical className="w-3.5 h-3.5" />
          Run Controlled Re-Experiment
        </button>

        {interventionResult && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 font-mono tabular-nums">
            <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-1">
              <div className="font-sans font-bold text-[var(--amber)] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Incident Baseline
              </div>
              <div>
                {report.failure.primaryMetricLabel}: <strong>{report.failure.primaryMetricValue}</strong>
              </div>
              <div className="text-[var(--ink-2)]">
                {report.failure.secondaryMetricLabel}: <strong>{report.failure.secondaryMetricValue}</strong>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-1">
              <div
                className={`font-sans font-bold flex items-center gap-1.5 ${
                  interventionResult.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                }`}
              >
                {interventionResult.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {interventionResult.verdictLabel}
              </div>
              <div>
                {interventionResult.metrics.primaryMetricLabel}:{' '}
                <strong>{interventionResult.metrics.primaryMetricValue}</strong>
              </div>
              <div className="text-[var(--ink-2)]">
                {interventionResult.metrics.secondaryMetricLabel}:{' '}
                <strong>{interventionResult.metrics.secondaryMetricValue}</strong>
              </div>
              <p className="font-sans text-[11px] text-[var(--muted)] pt-1">
                {interventionResult.feedback}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Post-Mortem Unlocked After Diagnosis + Intervention (or Revealed) */}
      {(isDiagnosed || interventionResult?.passed) && (
        <div className="studio-card-inset p-4 space-y-2 border-[var(--emerald)]/60">
          <div className="font-display font-bold text-[var(--emerald)] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            Verified Post-Mortem · {scenario.title}
          </div>
          <p className="text-[var(--ink-2)] leading-relaxed">
            <strong>Mechanism:</strong> {scenario.underlyingCause}
          </p>
          <p className="text-[var(--ink-2)] leading-relaxed">
            <strong>Engineering Cure:</strong> {scenario.cureDescription}
          </p>
          <p className="text-[var(--muted)] leading-relaxed">
            <strong>Cure Limitations &amp; Trade-Offs:</strong> {scenario.cureLimitations}
          </p>
        </div>
      )}
    </div>
  );
};
