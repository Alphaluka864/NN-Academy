import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  compareGruVsLstmParams,
  computeInfoNceLoss,
  runGcnMessagePassing,
  runGruSequence,
  runVaeForward,
  simulateDiffusionSchedule,
  simulateGanTraining,
} from '../../engine/generativeAndGraph';
import { SimulationSnapshot } from '../../types/academy';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

type ArchFamily = 'gru' | 'gnn' | 'vae' | 'gan' | 'diffusion' | 'contrastive';

export const AdvancedArchitecturesLab: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
}> = ({ onSnapshotChange, onValidationPass }) => {
  const [family, setFamily] = useState<ArchFamily>('gru');

  // GRU state
  const [gruWz, setGruWz] = useState(0.8);
  const [gruBiasZ, setGruBiasZ] = useState(0.2);

  // GNN state (4-node graph adjacency toggle)
  const [edge01, setEdge01] = useState(1);
  const [edge12, setEdge12] = useState(1);
  const [edge23, setEdge23] = useState(1);
  const [edge03, setEdge03] = useState(0);

  // VAE state
  const [vaeBeta, setVaeBeta] = useState(1.0);
  const [vaeEps1, setVaeEps1] = useState(0.5);

  // GAN state
  const [ganTargetMean, setGanTargetMean] = useState(1.5);
  const [ganGLr, setGanGLr] = useState(0.18);
  const [ganDLr, setGanDLr] = useState(0.16);

  // Diffusion state
  const [diffSchedule, setDiffSchedule] = useState<'linear' | 'cosine'>('cosine');
  const [diffBetaMax, setDiffBetaMax] = useState(0.12);

  // Contrastive InfoNCE state
  const [posCosine, setPosCosine] = useState(0.86);
  const [negCosine, setNegCosine] = useState(0.22);
  const [tau, setTau] = useState(0.2);

  const gruSteps = useMemo(
    () => runGruSequence([1.2, 0.2, -0.4, 0.8, 0.1, 1.0], gruWz, 0.7, 0.9, gruBiasZ),
    [gruWz, gruBiasZ]
  );
  const gruParams = useMemo(() => compareGruVsLstmParams(16, 64), []);

  const gnnRes = useMemo(() => {
    const adj = [
      [0, edge01, 0, edge03],
      [edge01, 0, edge12, 0],
      [0, edge12, 0, edge23],
      [edge03, 0, edge23, 0],
    ];
    const feats = [
      [1.0, 0.2],
      [0.4, 0.9],
      [-0.2, 0.7],
      [0.8, -0.3],
    ];
    const w = [
      [0.9, 0.2],
      [0.3, 0.85],
    ];
    return runGcnMessagePassing(adj, feats, w);
  }, [edge01, edge12, edge23, edge03]);

  const vaeRes = useMemo(
    () => runVaeForward([0.9, 0.65, -0.4, -0.7], vaeBeta, [vaeEps1, -0.3], 0.85),
    [vaeBeta, vaeEps1]
  );

  const ganTraj = useMemo(
    () => simulateGanTraining(ganTargetMean, ganGLr, ganDLr, 16),
    [ganTargetMean, ganGLr, ganDLr]
  );

  const diffStates = useMemo(
    () => simulateDiffusionSchedule([1.0, -0.8, 0.6, -0.4], 12, diffBetaMax, diffSchedule),
    [diffBetaMax, diffSchedule]
  );

  const infoNce = useMemo(
    () => computeInfoNceLoss(posCosine, [negCosine, negCosine - 0.15, negCosine + 0.08], tau),
    [posCosine, negCosine, tau]
  );

  useEffect(() => {
    onSnapshotChange({
      labId: 'advanced-arch-lab',
      title: 'Specialized Deep Learning Architectures Lab',
      selectedComponent: family.toUpperCase(),
      summaryMetrics:
        family === 'gru'
          ? {
              FinalHidden: gruSteps[gruSteps.length - 1].h.toFixed(3),
              ParamSavingVsLSTM: `${gruParams.savingPct.toFixed(0)}%`,
            }
          : family === 'gnn'
            ? {
                Node0_Hop1: gnnRes.hop1Features[0].map((v) => v.toFixed(2)).join(','),
                Node0_Hop2: gnnRes.hop2Features[0].map((v) => v.toFixed(2)).join(','),
              }
            : family === 'vae'
              ? {
                  ReconMSE: vaeRes.reconMse.toFixed(4),
                  KL_Div: vaeRes.klDivergence.toFixed(4),
                  ELBO: vaeRes.elboLoss.toFixed(4),
                }
              : family === 'gan'
                ? {
                    GenMean: ganTraj[ganTraj.length - 1].genMean.toFixed(3),
                    D_Real: ganTraj[ganTraj.length - 1].dRealScore.toFixed(3),
                    D_Fake: ganTraj[ganTraj.length - 1].dFakeScore.toFixed(3),
                  }
                : family === 'diffusion'
                  ? {
                      FinalAlphaBar: diffStates[diffStates.length - 1].alphaBarT.toFixed(4),
                      FinalSNR_dB: diffStates[diffStates.length - 1].snrDb.toFixed(2),
                    }
                  : {
                      InfoNCE_Loss: infoNce.infoNceLoss.toFixed(4),
                      PosProb: `${(infoNce.posProbability * 100).toFixed(1)}%`,
                    },
    });
  }, [family, gruSteps, gruParams.savingPct, gnnRes, vaeRes, ganTraj, diffStates, infoNce, onSnapshotChange]);

  return (
    <LabShell
      title="Level 11D · Specialized Architectures (GRU, GNN, VAE, GAN, Diffusion, Contrastive)"
      subtitle="Dedicated interactive simulations for recurrent gating, graph message passing, variational ELBOs, adversarial min-max games, denoising schedules, and InfoNCE"
      selectedComponent={family.toUpperCase()}
      banner={
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'gru' as const, label: 'GRU Gating' },
            { id: 'gnn' as const, label: 'Graph Neural Net (GCN)' },
            { id: 'vae' as const, label: 'Autoencoder & VAE' },
            { id: 'gan' as const, label: 'GAN Min-Max' },
            { id: 'diffusion' as const, label: 'Diffusion (DDPM)' },
            { id: 'contrastive' as const, label: 'SimCLR / InfoNCE' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFamily(tab.id);
                onValidationPass?.('exploration-complete');
              }}
              className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                family === tab.id ? 'btn-pop' : 'btn-studio'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      }
      visualView={
        <div className="space-y-4 text-xs">
          {family === 'gru' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono tabular-nums">
                {gruSteps.map((s) => (
                  <div key={s.t} className="studio-card-inset p-3 space-y-1">
                    <div className="font-display font-bold text-[var(--teal)]">Step t={s.t}</div>
                    <div>x={s.x.toFixed(1)} · Update z={s.zGate.toFixed(2)}</div>
                    <div>Reset r={s.rGate.toFixed(2)}</div>
                    <div className="font-bold text-[var(--ink)]">h_t = {s.h.toFixed(3)}</div>
                  </div>
                ))}
              </div>
              <div className="studio-card-inset p-3 font-mono tabular-nums">
                GRU Params (16→64): <strong>{gruParams.gruParams}</strong> vs LSTM{' '}
                <strong>{gruParams.lstmParams}</strong> ({gruParams.savingPct.toFixed(0)}% parameter savings by merging forget+input into z_t)
              </div>
            </>
          )}

          {family === 'gnn' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono tabular-nums">
                <div className="studio-card-inset p-3.5 space-y-1.5">
                  <div className="font-display font-bold text-[var(--ink)]">
                    Normalized Adjacency D^(-1/2) Â D^(-1/2)
                  </div>
                  {gnnRes.normAdj.map((row, i) => (
                    <div key={i} className="text-[var(--ink-2)]">
                      N{i}: [{row.map((v) => v.toFixed(2)).join(', ')}]
                    </div>
                  ))}
                </div>
                <div className="studio-card-inset p-3.5 space-y-1.5">
                  <div className="font-display font-bold text-[var(--teal)]">
                    Propagated Node Embeddings (Hop-1 → Hop-2)
                  </div>
                  {gnnRes.hop1Features.map((h1, i) => (
                    <div key={i} className="text-[var(--ink-2)]">
                      N{i}: [{h1.map((v) => v.toFixed(2)).join(', ')}] → [
                      {gnnRes.hop2Features[i].map((v) => v.toFixed(2)).join(', ')}]
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {family === 'vae' && (
            <div className="space-y-3 font-mono tabular-nums">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Latent μ</div>
                  <div className="font-bold text-[var(--ink)] mt-1">
                    [{vaeRes.mu.map((v) => v.toFixed(2)).join(', ')}]
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Sampled z</div>
                  <div className="font-bold text-[var(--teal)] mt-1">
                    [{vaeRes.zLatent.map((v) => v.toFixed(2)).join(', ')}]
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">Recon MSE</div>
                  <div className="font-bold text-[var(--ink)] mt-1">{vaeRes.reconMse.toFixed(4)}</div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-[var(--muted)]">β·KL + MSE (ELBO)</div>
                  <div className="font-bold text-[var(--amber)] mt-1">{vaeRes.elboLoss.toFixed(4)}</div>
                </div>
              </div>
              <div className="studio-card-inset p-3 text-[var(--ink-2)]">
                Reconstructed Decoder Output: [{vaeRes.reconstructed.map((v) => v.toFixed(3)).join(', ')}]
              </div>
            </div>
          )}

          {family === 'gan' && (
            <div className="space-y-3 font-mono tabular-nums">
              {(() => {
                const last = ganTraj[ganTraj.length - 1];
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="studio-card-inset p-3">
                        <div className="text-[var(--muted)]">Target vs Gen Mean</div>
                        <div className="font-bold text-[var(--ink)] mt-1">
                          {ganTargetMean.toFixed(2)} vs {last.genMean.toFixed(2)}
                        </div>
                      </div>
                      <div className="studio-card-inset p-3">
                        <div className="text-[var(--muted)]">D(Real) / D(Fake)</div>
                        <div className="font-bold text-[var(--teal)] mt-1">
                          {last.dRealScore.toFixed(2)} / {last.dFakeScore.toFixed(2)}
                        </div>
                      </div>
                      <div className="studio-card-inset p-3">
                        <div className="text-[var(--muted)]">Gen Spread σ</div>
                        <div className="font-bold text-[var(--ink)] mt-1">{last.genSpread.toFixed(2)}</div>
                      </div>
                      <div className="studio-card-inset p-3">
                        <div className="text-[var(--muted)]">Collapse Guard</div>
                        <div
                          className={`font-bold mt-1 inline-flex items-center gap-1 ${
                            last.modeCollapseRisk ? 'text-[var(--amber)]' : 'text-[var(--emerald)]'
                          }`}
                        >
                          {last.modeCollapseRisk ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          {last.modeCollapseRisk ? 'RISK' : 'BALANCED'}
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {family === 'diffusion' && (
            <div className="studio-card-inset overflow-x-auto font-mono tabular-nums">
              <table className="w-full text-left">
                <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2">Step t</th>
                    <th className="px-3 py-2">β_t</th>
                    <th className="px-3 py-2">Signal √ᾱ_t</th>
                    <th className="px-3 py-2">Noise √(1−ᾱ_t)</th>
                    <th className="px-3 py-2">SNR (dB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {diffStates.filter((_, idx) => idx % 2 === 0 || idx === diffStates.length - 1).map((st) => (
                    <tr key={st.t}>
                      <td className="px-3 py-1.5 font-bold">t={st.t}</td>
                      <td className="px-3 py-1.5">{st.betaT.toFixed(4)}</td>
                      <td className="px-3 py-1.5 text-[var(--teal)]">{st.signalScale.toFixed(3)}</td>
                      <td className="px-3 py-1.5 text-[var(--amber)]">{st.noiseScale.toFixed(3)}</td>
                      <td className="px-3 py-1.5">{st.snrDb.toFixed(2)} dB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {family === 'contrastive' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono tabular-nums">
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Positive Cosine Sim</div>
                <div className="text-lg font-bold text-[var(--teal)] mt-1">{posCosine.toFixed(2)}</div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Positive Alignment Prob</div>
                <div className="text-lg font-bold text-[var(--emerald)] mt-1">
                  {(infoNce.posProbability * 100).toFixed(1)}%
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">InfoNCE Loss</div>
                <div className="text-lg font-bold text-[var(--amber)] mt-1">
                  {infoNce.infoNceLoss.toFixed(4)}
                </div>
              </div>
            </div>
          )}
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)]">
          {family === 'gru' && (
            <>
              <div>z_t = σ(W_z x_t + U_z h_{'{t-1}'} + b_z) · r_t = σ(W_r x_t + U_r h_{'{t-1}'})</div>
              <div>h_t = (1 − z_t) ⊙ h_{'{t-1}'} + z_t ⊙ tanh(W_h x_t + U_h (r_t ⊙ h_{'{t-1}'}))</div>
            </>
          )}
          {family === 'gnn' && (
            <div>H^(l+1) = ReLU(D^(-1/2) (A + I) D^(-1/2) H^(l) W^(l)) — symmetric degree normalization prevents degree explosion.</div>
          )}
          {family === 'vae' && (
            <div>L_ELBO = ‖x − Dec(μ + σ⊙ε)‖² + β · (-0.5 Σ(1 + logσ² − μ² − σ²))</div>
          )}
          {family === 'gan' && (
            <div>min_G max_D E[log D(x)] + E[log(1 − D(G(z)))] (Equilibrium at D = 0.5)</div>
          )}
          {family === 'diffusion' && (
            <div>q(x_t | x_0) = N(√ᾱ_t x_0, (1 − ᾱ_t) I) where ᾱ_t = Π (1 − β_s)</div>
          )}
          {family === 'contrastive' && (
            <div>L_InfoNCE = −log[ exp(sim(z_i, z_j)/τ) / Σ_k exp(sim(z_i, z_k)/τ) ]</div>
          )}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs text-[var(--ink-2)]">
          Browser numerical simulation for {family.toUpperCase()}. Parameters update exact tensor equations on every control change.
        </div>
      }
      controls={
        <div className="space-y-3 text-xs">
          {family === 'gru' && (
            <>
              <SliderRow label="Input Weight W_z" value={gruWz} min={-1.5} max={1.5} step={0.1} onChange={setGruWz} />
              <SliderRow label="Update Gate Bias b_z" value={gruBiasZ} min={-2} max={2} step={0.2} onChange={setGruBiasZ} />
            </>
          )}
          {family === 'gnn' && (
            <div className="space-y-2">
              <div className="font-semibold text-[var(--muted)]">Toggle Graph Edges</div>
              {[
                { label: 'Edge N0 ↔ N1', val: edge01, set: setEdge01 },
                { label: 'Edge N1 ↔ N2', val: edge12, set: setEdge12 },
                { label: 'Edge N2 ↔ N3', val: edge23, set: setEdge23 },
                { label: 'Edge N0 ↔ N3 (Cycle)', val: edge03, set: setEdge03 },
              ].map((edge) => (
                <button
                  key={edge.label}
                  type="button"
                  onClick={() => edge.set(edge.val ? 0 : 1)}
                  className={`w-full py-1.5 px-3 font-mono ${edge.val ? 'btn-pop' : 'btn-studio'}`}
                >
                  {edge.label}: {edge.val ? 'CONNECTED' : 'ABSENT'}
                </button>
              ))}
            </div>
          )}
          {family === 'vae' && (
            <>
              <SliderRow label="KL Weight β" value={vaeBeta} min={0} max={4} step={0.2} onChange={setVaeBeta} />
              <SliderRow label="Reparam Noise ε₁" value={vaeEps1} min={-2} max={2} step={0.1} onChange={setVaeEps1} />
            </>
          )}
          {family === 'gan' && (
            <>
              <SliderRow label="Target Real Mean" value={ganTargetMean} min={0.5} max={3.0} step={0.1} onChange={setGanTargetMean} />
              <SliderRow label="Generator LR" value={ganGLr} min={0.05} max={0.5} step={0.02} onChange={setGanGLr} />
              <SliderRow label="Discriminator LR" value={ganDLr} min={0.02} max={0.4} step={0.02} onChange={setGanDLr} />
            </>
          )}
          {family === 'diffusion' && (
            <>
              <div className="flex gap-1.5">
                {(['cosine', 'linear'] as const).map((sch) => (
                  <button
                    key={sch}
                    type="button"
                    onClick={() => setDiffSchedule(sch)}
                    className={`flex-1 py-1.5 font-mono uppercase ${
                      diffSchedule === sch ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {sch}
                  </button>
                ))}
              </div>
              <SliderRow label="β_max" value={diffBetaMax} min={0.04} max={0.35} step={0.02} onChange={setDiffBetaMax} />
            </>
          )}
          {family === 'contrastive' && (
            <>
              <SliderRow label="Positive Cosine Sim" value={posCosine} min={0.1} max={0.99} step={0.02} onChange={setPosCosine} />
              <SliderRow label="Negative Cosine Sim" value={negCosine} min={-0.5} max={0.8} step={0.02} onChange={setNegCosine} />
              <SliderRow label="Temperature τ" value={tau} min={0.05} max={1.0} step={0.05} onChange={setTau} />
            </>
          )}
        </div>
      }
    />
  );
};
