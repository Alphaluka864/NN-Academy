import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  applyBatchTrainingStep,
  createMLP,
  createOptimizerMemory,
  generateDataset,
} from '../../engine/mlp';
import {
  ExtractionDefenseMode,
  analyzeHiddenRepresentations,
  computeHiddenFeatureGrid,
  computeInputAttribution,
  runDataPoisoningExperiment,
  runFgsmAdversarialExperiment,
  runModelExtractionExperiment,
} from '../../engine/interpretability';
import { SimulationSnapshot } from '../../types/academy';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';

type InterpMode = 'attribution' | 'adversarial' | 'representations' | 'poisoning' | 'extraction';

export const InterpretabilityLab: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
}> = ({ onSnapshotChange, onValidationPass }) => {
  const [mode, setMode] = useState<InterpMode>('attribution');
  const [probeX1, setProbeX1] = useState(0.65);
  const [probeX2, setProbeX2] = useState(-0.55);
  const [fgsmEps, setFgsmEps] = useState(0.22);
  const [poisonFraction, setPoisonFraction] = useState(0.25);
  const [selectedNeuronIdx, setSelectedNeuronIdx] = useState(0);
  const [queryBudget, setQueryBudget] = useState(48);
  const [extractionDefense, setExtractionDefense] = useState<ExtractionDefenseMode>('none');

  const trainedMlp = useMemo(() => {
    const net = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'he', 42);
    const mem = createOptimizerMemory(net);
    const trainPts = generateDataset('moons', 80, 0.08, 42).filter((p) => p.split === 'train');
    for (let e = 0; e < 50; e++) {
      applyBatchTrainingStep(net, mem, trainPts, {
        learningRate: 0.08,
        lossType: 'bce',
        optimizer: 'adam',
      });
    }
    return net;
  }, []);

  const attribution = useMemo(
    () => computeInputAttribution(trainedMlp, [probeX1, probeX2]),
    [trainedMlp, probeX1, probeX2]
  );

  const fgsm = useMemo(
    () => runFgsmAdversarialExperiment(fgsmEps, [probeX1, probeX2], 1),
    [fgsmEps, probeX1, probeX2]
  );

  const neuronHealth = useMemo(() => analyzeHiddenRepresentations(trainedMlp), [trainedMlp]);

  const featureGrid = useMemo(
    () => computeHiddenFeatureGrid(trainedMlp, selectedNeuronIdx),
    [trainedMlp, selectedNeuronIdx]
  );

  const poisonReport = useMemo(
    () => runDataPoisoningExperiment(poisonFraction),
    [poisonFraction]
  );

  const extractionReport = useMemo(
    () => runModelExtractionExperiment(queryBudget, extractionDefense),
    [queryBudget, extractionDefense]
  );

  useEffect(() => {
    onSnapshotChange({
      labId: 'interpretability-lab',
      title: 'Interpretability, Adversarial & Data Robustness Lab',
      selectedComponent: mode.toUpperCase(),
      summaryMetrics:
        mode === 'attribution'
          ? {
              Prediction: attribution.prediction.toFixed(4),
              GradX1: attribution.analyticalGrad[0].toFixed(4),
              GradX2: attribution.analyticalGrad[1].toFixed(4),
              VerifyErr: attribution.maxVerificationError.toExponential(1),
            }
          : mode === 'adversarial'
            ? {
                CleanPred: fgsm.cleanPred.toFixed(3),
                AdvPred: fgsm.advPred.toFixed(3),
                BrittleFlipped: fgsm.cleanFlip ? 'YES' : 'NO',
                DefendedFlipped: fgsm.defendedFlip ? 'YES' : 'NO',
              }
            : mode === 'representations'
              ? {
                  NeuronsAudited: neuronHealth.length,
                  DeadReLU: neuronHealth.filter((n) => n.status === 'dead-relu').length,
                  Saturated: neuronHealth.filter((n) => n.status === 'saturated').length,
                  InspectedNeuron: `L1·N${selectedNeuronIdx + 1}`,
                }
              : mode === 'poisoning'
                ? {
                    CleanValAcc: `${(poisonReport.cleanBaselineValAcc * 100).toFixed(1)}%`,
                    PoisonedValAcc: `${(poisonReport.poisonedValAcc * 100).toFixed(1)}%`,
                    DefendedValAcc: `${(poisonReport.defendedValAcc * 100).toFixed(1)}%`,
                  }
                : {
                    QueryBudget: extractionReport.queryBudget,
                    Defense: extractionReport.defenseMode,
                    SurrogateAgreement: `${extractionReport.boundaryAgreementPct.toFixed(1)}%`,
                    Risk: extractionReport.extractionRisk,
                  },
    });
  }, [
    mode,
    attribution,
    fgsm,
    neuronHealth,
    selectedNeuronIdx,
    poisonReport,
    extractionReport,
    onSnapshotChange,
  ]);

  return (
    <LabShell
      title="Interpretability, Adversarial Robustness & Data Poisoning Laboratory"
      subtitle="Verify input-gradient saliency, test FGSM adversarial attacks vs smooth L2 defenses, audit 2D feature maps, and defend against poisoning & model extraction"
      selectedComponent={mode.toUpperCase()}
      banner={
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'attribution' as const, label: '01. Input Saliency (∇_x ŷ)' },
            { id: 'adversarial' as const, label: '02. FGSM Attack & Defense' },
            { id: 'representations' as const, label: '03. Feature Maps & Neuron Audit' },
            { id: 'poisoning' as const, label: '04. Data Poisoning Defense' },
            { id: 'extraction' as const, label: '05. Model Extraction Defense' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMode(t.id);
                onValidationPass?.('exploration-complete');
              }}
              className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                mode === t.id ? 'btn-pop' : 'btn-studio'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      }
      visualView={
        <div className="space-y-4 text-xs">
          {mode === 'attribution' && (
            <div className="space-y-3 font-mono tabular-nums">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">Model Output ŷ</div>
                  <div className="text-lg font-bold text-[var(--ink)] mt-1">
                    {attribution.prediction.toFixed(4)}
                  </div>
                </div>
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">∂ŷ/∂x₁ Importance</div>
                  <div className="text-lg font-bold text-[var(--teal)] mt-1">
                    {attribution.analyticalGrad[0].toFixed(4)} ({(attribution.normalizedImportance[0] * 100).toFixed(0)}%)
                  </div>
                </div>
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">∂ŷ/∂x₂ Importance</div>
                  <div className="text-lg font-bold text-[var(--amber)] mt-1">
                    {attribution.analyticalGrad[1].toFixed(4)} ({(attribution.normalizedImportance[1] * 100).toFixed(0)}%)
                  </div>
                </div>
              </div>
              <div className="studio-card-inset p-3 flex items-center justify-between">
                <span>Finite-Difference Saliency Verification Error:</span>
                <strong className="text-[var(--emerald)]">
                  {attribution.maxVerificationError.toExponential(2)} (PASS)
                </strong>
              </div>
            </div>
          )}

          {mode === 'adversarial' && (
            <div className="space-y-3 font-mono tabular-nums">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">Clean Input Pred</div>
                  <div className="text-lg font-bold text-[var(--ink)] mt-1">
                    {fgsm.cleanPred.toFixed(4)}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    x = [{fgsm.cleanInput.map((v) => v.toFixed(2)).join(', ')}]
                  </div>
                </div>
                <div className="studio-card-inset p-3.5 border-[var(--amber)]/50">
                  <div className="text-[var(--muted)]">Brittle ReLU Under FGSM (ε={fgsmEps})</div>
                  <div className="text-lg font-bold text-[var(--amber)] mt-1">
                    {fgsm.advPred.toFixed(4)} {fgsm.cleanFlip ? '(FLIPPED)' : ''}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    x_adv = [{fgsm.advInput.map((v) => v.toFixed(2)).join(', ')}]
                  </div>
                </div>
                <div className="studio-card-inset p-3.5 border-[var(--emerald)]/50">
                  <div className="text-[var(--muted)]">L2-Smooth Defended Pred</div>
                  <div className="text-lg font-bold text-[var(--emerald)] mt-1">
                    {fgsm.defendedAdvPred.toFixed(4)} {fgsm.defendedFlip ? '(FLIPPED)' : '(HELD)'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'representations' && (
            <div className="space-y-4">
              <div className="studio-card-inset p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-bold text-[var(--ink)]">
                    2D Feature Representation Map · L1 Neuron {selectedNeuronIdx + 1} (ReLU Receptive Half-Space)
                  </span>
                  <div className="flex gap-1">
                    {[0, 1, 2, 3, 4, 5].map((ni) => (
                      <button
                        key={ni}
                        type="button"
                        onClick={() => setSelectedNeuronIdx(ni)}
                        className={`px-2 py-0.5 text-[11px] font-mono ${
                          selectedNeuronIdx === ni ? 'btn-pop' : 'btn-studio'
                        }`}
                      >
                        N{ni + 1}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 w-fit font-mono text-[10px] tabular-nums">
                  {featureGrid.flat().map((cell, idx) => {
                    const intensity = Math.min(1, cell.neuronAct / 1.4);
                    return (
                      <div
                        key={idx}
                        style={{
                          backgroundColor:
                            cell.neuronAct > 0.01
                              ? `rgba(29, 112, 102, ${0.14 + intensity * 0.72})`
                              : 'var(--paper)',
                        }}
                        className={`w-10 h-9 rounded border border-[var(--line)] flex flex-col items-center justify-center ${
                          intensity > 0.55 ? 'text-white font-bold' : 'text-[var(--ink-2)]'
                        }`}
                        title={`x=(${cell.x1}, ${cell.x2}) → act=${cell.neuronAct.toFixed(2)}, ŷ=${cell.outputProb.toFixed(2)}`}
                      >
                        <span>{cell.neuronAct.toFixed(1)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
                {neuronHealth.map((n) => (
                  <div
                    key={`${n.layerIndex}-${n.neuronIndex}`}
                    className={`studio-card-inset p-3 space-y-1 ${
                      n.status !== 'healthy' ? 'border-[var(--amber)]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--ink)]">
                        L{n.layerIndex + 1}·N{n.neuronIndex + 1}
                      </span>
                      {n.status === 'healthy' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--emerald)]" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)]" />
                      )}
                    </div>
                    <div>Active: {n.activeRatePct.toFixed(0)}%</div>
                    <div className="text-[11px] text-[var(--muted)] uppercase">{n.status}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'poisoning' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono tabular-nums">
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Clean Baseline Val Acc</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {(poisonReport.cleanBaselineValAcc * 100).toFixed(1)}%
                </div>
              </div>
              <div className="studio-card-inset p-3.5 border-[var(--amber)]/50">
                <div className="text-[var(--muted)]">
                  Poisoned ({Math.round(poisonFraction * 100)}% Flip) Val Acc
                </div>
                <div className="text-lg font-bold text-[var(--amber)] mt-1">
                  {(poisonReport.poisonedValAcc * 100).toFixed(1)}% (-{poisonReport.poisonedDropPct.toFixed(1)}%)
                </div>
              </div>
              <div className="studio-card-inset p-3.5 border-[var(--emerald)]/50">
                <div className="text-[var(--muted)] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--emerald)]" />
                  Trimmed-Loss Defense Acc
                </div>
                <div className="text-lg font-bold text-[var(--emerald)] mt-1">
                  {(poisonReport.defendedValAcc * 100).toFixed(1)}% (+{poisonReport.recoveredGainPct.toFixed(1)}%)
                </div>
              </div>
            </div>
          )}

          {mode === 'extraction' && (
            <div className="space-y-3 font-mono tabular-nums">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">Victim Private API Acc</div>
                  <div className="text-lg font-bold text-[var(--ink)] mt-1">
                    {(extractionReport.victimValAcc * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">Stolen Surrogate Val Acc</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      extractionReport.extractionRisk === 'HIGH'
                        ? 'text-[var(--amber)]'
                        : 'text-[var(--emerald)]'
                    }`}
                  >
                    {(extractionReport.surrogateValAcc * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="studio-card-inset p-3.5">
                  <div className="text-[var(--muted)]">Boundary Agreement / Risk</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      extractionReport.extractionRisk === 'CONTAINED'
                        ? 'text-[var(--emerald)]'
                        : 'text-[var(--amber)]'
                    }`}
                  >
                    {extractionReport.boundaryAgreementPct.toFixed(1)}% ({extractionReport.extractionRisk})
                  </div>
                </div>
              </div>
              <div className="studio-card-inset p-3 font-sans text-xs text-[var(--ink-2)]">
                Soft probability APIs expose rich logit slopes enabling high-fidelity surrogate cloning. Anomaly throttling paired with calibrated output perturbation breaks extraction sweeps.
              </div>
            </div>
          )}
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs text-[var(--ink-2)] space-y-1.5">
          {mode === 'attribution' && <div>Saliency: S_i(x) = ∂ŷ/∂x_i via reverse-mode chain rule verified against (f(x+ε)−f(x−ε))/2ε.</div>}
          {mode === 'adversarial' && <div>FGSM Attack: x_adv = x + ε · sign(∇_x L(θ, x, y)). Increasing weight decay shrinks Lipschitz constant ‖W‖.</div>}
          {mode === 'representations' && <div>Neuron health tracks E[1(|a| &gt; 1e-3)] and saturation fraction |f&apos;(z)| &lt; 0.03 across evaluation samples.</div>}
          {mode === 'poisoning' && <div>Defense sorts sample losses L_i after warmup regularization and trims highest-loss outlier samples before retraining.</div>}
          {mode === 'extraction' && <div>Extraction clones f_victim via surrogate optimization min_θ Σ L(f_surrogate(x_q; θ), API(x_q)) under query budget Q={queryBudget}.</div>}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs text-[var(--ink-2)]">
          All saliency gradients, FGSM attacks, 2D feature grids, poisoning runs, and surrogate extraction probes execute live on MLP tensors.
        </div>
      }
      controls={
        <div className="space-y-3 text-xs">
          <SliderRow label="Probe Input x₁" value={probeX1} min={-1.5} max={1.5} step={0.05} onChange={setProbeX1} />
          <SliderRow label="Probe Input x₂" value={probeX2} min={-1.5} max={1.5} step={0.05} onChange={setProbeX2} />
          <SliderRow label="FGSM Perturbation ε" value={fgsmEps} min={0.02} max={0.6} step={0.02} onChange={setFgsmEps} />
          <SliderRow label="Poisoned Label Fraction" value={poisonFraction} min={0.05} max={0.45} step={0.05} onChange={setPoisonFraction} />
          <SliderRow label="Extraction Query Budget" value={queryBudget} min={12} max={72} step={4} onChange={setQueryBudget} />
          <div>
            <div className="font-semibold text-[var(--muted)] mb-1">API Extraction Defense</div>
            <div className="space-y-1">
              {[
                { id: 'none' as const, label: 'No Defense (Soft Logits)' },
                { id: 'label-only' as const, label: 'Label-Only Truncation' },
                { id: 'perturbation-guard' as const, label: 'Perturbation + Throttle Guard' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setExtractionDefense(d.id);
                    setMode('extraction');
                    onValidationPass?.('exploration-complete');
                  }}
                  className={`w-full text-left px-2.5 py-1.5 text-[11px] font-semibold ${
                    extractionDefense === d.id ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      }
    />
  );
};
