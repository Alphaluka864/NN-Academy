import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  CNN_KERNELS,
  SAMPLE_IMAGE_GRIDS,
  RNN_SEQUENCE_PRESETS,
  runConvolution2D,
  traceReceptiveField,
  computeConv2DStats,
  runRnnSequence,
  computeRnnMemoryRetention,
  runSelfAttention,
  computeAttentionHeadStats,
  runMultiHeadAttention,
} from '../../engine/architectures';
import {
  HARDWARE_TARGETS,
  HardwareTargetId,
  analyzeHardwareDeployment,
  simulateProductionCanary,
  generateDeploymentArtifact,
} from '../../engine/advancedEngineering';
import {
  PYTHON_ENGINEERING_PROJECTS,
  ProjectId,
  ProjectRunReport,
  runProjectSuite,
} from '../../engine/pythonProjects';
import { SimulationSnapshot } from '../../types/academy';
import {
  CheckCircle2,
  AlertTriangle,
  Play,
  StepForward,
  ArrowRight,
  Copy,
  Check,
} from 'lucide-react';

interface ArchLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (type: 'cnn-edge-detect' | 'attention-causal-mask' | 'exploration-complete') => void;
}

export const CnnConvolutionLab: React.FC<ArchLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [sampleKey, setSampleKey] = useState<string>('digit_7');
  const [grid, setGrid] = useState<number[][]>(() =>
    SAMPLE_IMAGE_GRIDS.digit_7.grid.map((r) => [...r])
  );
  const [kernelKey, setKernelKey] = useState<string>('sobel_x');
  const [kernel, setKernel] = useState<number[][]>(() =>
    CNN_KERNELS.sobel_x.kernel.map((r) => [...r])
  );
  const [stride, setStride] = useState(1);
  const [padding, setPadding] = useState(1);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 1, c: 2 });

  const conv = useMemo(
    () => runConvolution2D(grid, kernel, stride, padding),
    [grid, kernel, stride, padding]
  );

  const safeR = Math.min(selectedCell.r, Math.max(0, conv.featureMap.length - 1));
  const safeC = Math.min(selectedCell.c, Math.max(0, (conv.featureMap[0]?.length ?? 1) - 1));
  const cellVal = conv.featureMap[safeR]?.[safeC] ?? 0;

  const rfTrace = useMemo(
    () => traceReceptiveField(conv.paddedGrid, kernel, safeR, safeC, stride),
    [conv.paddedGrid, kernel, safeR, safeC, stride]
  );

  const convStats = useMemo(() => computeConv2DStats(conv, kernel.length), [conv, kernel.length]);

  useEffect(() => {
    if (kernelKey === 'sobel_x' && padding === 1) {
      onValidationPass?.('cnn-edge-detect');
    }
  }, [kernelKey, padding, onValidationPass]);

  useEffect(() => {
    const patchSize = kernel.length * kernel.length;
    const outCells = Math.max(1, conv.outSize * conv.outSize);
    const poolCells = Math.max(1, Math.floor(conv.outSize / 2) ** 2);
    onSnapshotChange({
      labId: 'cnn-lab',
      title: 'CNN 2D Convolution & Receptive Field Lab',
      selectedComponent: `FeatureMap[${safeR}, ${safeC}] = ${cellVal.toFixed(2)}`,
      summaryMetrics: {
        Kernel: CNN_KERNELS[kernelKey]?.name ?? 'Custom',
        Stride: stride,
        Padding: padding,
        OutputShape: `${conv.outSize}×${conv.outSize}`,
      },
      architectureLayers: [
        {
          id: 'cnn-conv',
          label: `Conv2D (${kernel.length}×${kernel.length})`,
          inFeatures: patchSize,
          outFeatures: outCells,
          activation: 'relu',
          connections: patchSize * outCells,
        },
        {
          id: 'cnn-pool',
          label: 'Pool2D Downsample',
          inFeatures: outCells,
          outFeatures: poolCells,
          activation: 'relu',
          connections: outCells * poolCells,
        },
        {
          id: 'cnn-head',
          label: 'Classifier Head',
          inFeatures: poolCells,
          outFeatures: 10,
          activation: 'sigmoid',
          connections: poolCells * 10,
        },
      ],
      architectureTopology: `Conv ${kernel.length}×${kernel.length} (${patchSize}→${outCells}) → ${poolCells} → 10`,
    });
  }, [safeR, safeC, cellVal, kernelKey, kernel.length, stride, padding, conv.outSize, onSnapshotChange]);

  const togglePixel = (r: number, c: number) => {
    setGrid((prev) =>
      prev.map((row, ri) => row.map((v, ci) => (ri === r && ci === c ? (v > 0.5 ? 0 : 1) : v)))
    );
  };

  const stepReceptiveField = () => {
    const maxIdx = conv.outSize - 1;
    if (safeC < maxIdx) {
      setSelectedCell({ r: safeR, c: safeC + 1 });
    } else if (safeR < maxIdx) {
      setSelectedCell({ r: safeR + 1, c: 0 });
    } else {
      setSelectedCell({ r: 0, c: 0 });
    }
  };

  return (
    <LabShell
      title="Level 11A · Convolutional Neural Network Laboratory"
      subtitle="Paint pixels or sweep the 3×3 kernel window across the feature map and 2×2 MaxPool stages"
      selectedComponent={`Output[${safeR},${safeC}] = ${cellVal.toFixed(1)}`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            {CNN_KERNELS[kernelKey]?.description ?? 'Custom 3×3 spatial convolution filter.'}
          </span>
          <span className="font-mono tabular-nums text-[var(--teal)] font-semibold">
            {convStats.convMacs} MACs · Active ReLU {(convStats.activeReLURatio * 100).toFixed(0)}%
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div>
              <div className="text-xs font-display font-bold text-[var(--ink)] mb-1.5">
                1. Input Grid (8×8 · Click to draw)
              </div>
              <div className="grid grid-cols-8 gap-0.5 p-2 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] w-fit">
                {grid.map((row, r) =>
                  row.map((val, c) => {
                    const inPatch =
                      r + padding >= safeR * stride &&
                      r + padding < safeR * stride + 3 &&
                      c + padding >= safeC * stride &&
                      c + padding < safeC * stride + 3;
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        onClick={() => togglePixel(r, c)}
                        className={`w-6 h-6 text-[9px] font-mono rounded-xs border transition-colors ${
                          inPatch
                            ? 'border-[var(--amber)] ring-1 ring-[var(--amber)]'
                            : 'border-[var(--line)]'
                        } ${
                          val > 0.5
                            ? 'bg-[var(--ink)] text-[var(--paper)] font-bold'
                            : 'bg-[var(--sheet)] text-[var(--muted)]'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-display font-bold text-[var(--ink)] mb-1.5">
                2. Feature Map ({conv.outSize}×{conv.outSize})
              </div>
              <div
                className="grid gap-0.5 p-2 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] w-fit"
                style={{ gridTemplateColumns: `repeat(${conv.outSize}, minmax(0, 1fr))` }}
              >
                {conv.featureMap.map((row, r) =>
                  row.map((val, c) => {
                    const active = r === safeR && c === safeC;
                    const mag = Math.min(1, Math.abs(val) / 4);
                    return (
                      <button
                        key={`f-${r}-${c}`}
                        type="button"
                        onClick={() => setSelectedCell({ r, c })}
                        style={{
                          backgroundColor:
                            val > 0
                              ? `rgba(29, 112, 102, ${0.14 + mag * 0.72})`
                              : val < 0
                                ? `rgba(184, 96, 47, ${0.14 + mag * 0.72})`
                                : 'var(--sheet)',
                        }}
                        className={`w-7 h-7 text-[9px] font-mono tabular-nums rounded-xs border ${
                          active
                            ? 'border-[var(--ink)] ring-2 ring-[var(--amber)] font-bold'
                            : 'border-[var(--line)]'
                        } ${mag > 0.5 ? 'text-white' : 'text-[var(--ink)]'}`}
                      >
                        {Number.isInteger(val) ? val.toFixed(0) : val.toFixed(1)}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-display font-bold text-[var(--ink)] mb-1.5">
                3. ReLU + 2×2 MaxPool ({conv.pooledMap.length}×{conv.pooledMap[0]?.length ?? 0})
              </div>
              <div
                className="grid gap-1 p-2 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] w-fit"
                style={{
                  gridTemplateColumns: `repeat(${conv.pooledMap[0]?.length ?? 1}, minmax(0, 1fr))`,
                }}
              >
                {conv.pooledMap.map((row, r) =>
                  row.map((val, c) => (
                    <div
                      key={`p-${r}-${c}`}
                      className="w-9 h-9 flex items-center justify-center text-xs font-mono tabular-nums rounded-md border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] text-[var(--ink)] font-bold"
                    >
                      {val.toFixed(1)}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Live 3x3 Receptive Field MAC Trace */}
          <div className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-display font-bold text-[var(--ink)]">
                Receptive Field Dot-Product at FeatureMap[{safeR}, {safeC}]
              </div>
              <div className="text-xs font-mono tabular-nums text-[var(--muted)]">
                Raw Sum = <strong className="text-[var(--ink)]">{rfTrace.sum.toFixed(2)}</strong> · ReLU ={' '}
                <strong className="text-[var(--emerald)]">{rfTrace.relu.toFixed(2)}</strong>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 font-mono text-[11px] tabular-nums">
              {rfTrace.cells.map((cell) => (
                <div
                  key={`${cell.kr}-${cell.kc}`}
                  className={`px-2 py-1 rounded border text-center ${
                    cell.product > 0
                      ? 'bg-[var(--teal-soft)] border-[var(--teal)] text-[var(--ink)]'
                      : cell.product < 0
                        ? 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--ink)]'
                        : 'bg-[var(--paper)] border-[var(--line)] text-[var(--muted)]'
                  }`}
                >
                  {cell.pixel}×{cell.weight}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={stepReceptiveField}
              className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <StepForward className="w-3.5 h-3.5" />
              Sweep Kernel
            </button>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-semibold">
            Output Spatial Shape: ⌊(8 + 2×{padding} − 3) / {stride}⌋ + 1 = {conv.outSize}×{conv.outSize}
          </div>
          <div>
            Receptive Field Window Top-Left in Padded Grid: ({safeR * stride}, {safeC * stride})
          </div>
          <div>
            Element-wise Dot Product: Σ pixel·weight ={' '}
            <strong className="text-[var(--teal)]">{cellVal.toFixed(2)}</strong> → ReLU ={' '}
            <strong className="text-[var(--emerald)]">{Math.max(0, cellVal).toFixed(2)}</strong>
          </div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
          <div>
            Input Tensor: (1, 1, 8, 8) → Padded: (1, 1, {8 + 2 * padding}, {8 + 2 * padding})
          </div>
          <div>
            Conv2D Kernel: (1, 1, 3, 3) · Stride={stride} · Padding={padding} · Total MACs={convStats.convMacs}
          </div>
          <div>
            Feature Map: (1, 1, {conv.outSize}, {conv.outSize}) [min={convStats.featureMin.toFixed(1)}, max=
            {convStats.featureMax.toFixed(1)}]
          </div>
          <div>
            MaxPool2D (2×2): (1, 1, {conv.pooledMap.length}, {conv.pooledMap[0]?.length ?? 0})
          </div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">Sample Image</label>
            <select
              value={sampleKey}
              onChange={(e) => {
                setSampleKey(e.target.value);
                setGrid(SAMPLE_IMAGE_GRIDS[e.target.value].grid.map((r) => [...r]));
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.entries(SAMPLE_IMAGE_GRIDS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setGrid((prev) => prev.map((r) => r.map((v) => (v > 0.5 ? 0 : 1))))}
              className="btn-studio flex-1 py-1.5 text-[11px] font-semibold"
            >
              Invert Pixels
            </button>
            <button
              type="button"
              onClick={() => setGrid(Array.from({ length: 8 }, () => Array(8).fill(0)))}
              className="btn-studio flex-1 py-1.5 text-[11px] font-semibold"
            >
              Clear Grid
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Convolution Kernel (Editable)
            </label>
            <select
              value={kernelKey}
              onChange={(e) => {
                setKernelKey(e.target.value);
                setKernel(CNN_KERNELS[e.target.value].kernel.map((r) => [...r]));
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.entries(CNN_KERNELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1 w-36">
            {kernel.map((row, kr) =>
              row.map((val, kc) => (
                <input
                  key={`${kr}-${kc}`}
                  type="number"
                  step={0.1}
                  value={val}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    const v = Number.isFinite(parsed) ? parsed : 0;
                    setKernel((prev) =>
                      prev.map((r, ri) => r.map((x, ci) => (ri === kr && ci === kc ? v : x)))
                    );
                  }}
                  className="w-11 px-1 py-1 text-center text-xs font-mono tabular-nums rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                />
              ))
            )}
          </div>

          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setStride(stride === 1 ? 2 : 1)}
              className="btn-studio flex-1 py-1.5 font-mono font-semibold"
            >
              Stride: {stride}
            </button>
            <button
              type="button"
              onClick={() => setPadding(padding === 0 ? 1 : 0)}
              className="btn-studio flex-1 py-1.5 font-mono font-semibold"
            >
              Padding: {padding}
            </button>
          </div>
        </div>
      }
    />
  );
};

export const RnnSequenceLab: React.FC<{ onSnapshotChange: (s: SimulationSnapshot) => void }> = ({
  onSnapshotChange,
}) => {
  const [presetKey, setPresetKey] = useState<keyof typeof RNN_SEQUENCE_PRESETS>('signal_decay');
  const [wxh, setWxh] = useState(0.9);
  const [whh, setWhh] = useState(0.85);
  const [bias, setBias] = useState(0.0);

  const preset = RNN_SEQUENCE_PRESETS[presetKey];
  const states = useMemo(
    () => runRnnSequence(preset.inputs, wxh, whh, bias),
    [preset.inputs, wxh, whh, bias]
  );
  const retention = useMemo(() => computeRnnMemoryRetention(states, whh), [states, whh]);

  useEffect(() => {
    onSnapshotChange({
      labId: 'rnn-lab',
      title: 'RNN Unrolled Sequence & BPTT Lab',
      selectedComponent: `W_hh=${whh.toFixed(2)} (${retention.regime})`,
      summaryMetrics: {
        Sequence: preset.name,
        FinalHidden: retention.finalHidden.toFixed(4),
        BPTT_t0_Survival: `${(retention.t0Sensitivity * 100).toFixed(2)}%`,
        Regime: retention.regime.toUpperCase(),
      },
    });
  }, [whh, preset.name, retention, onSnapshotChange]);

  return (
    <LabShell
      title="Level 11B · Recurrent Neural Network (BPTT) Laboratory"
      subtitle="Trace hidden state h_t unrolling forward and backward gradient survival ∂h_T/∂h_0 through time"
      selectedComponent={`W_hh = ${whh.toFixed(2)} (${retention.regime.toUpperCase()})`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">{preset.description}</span>
          <span
            className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${
              retention.regime === 'balanced' ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
            }`}
          >
            {retention.regime === 'balanced' ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            {retention.regime.toUpperCase()} · t=0 Grad Survival {(retention.t0Sensitivity * 100).toFixed(1)}%
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {states.map((st, idx) => {
              const survivalPct = Math.min(100, Math.round(st.cumulativeGradFactor * 100));
              return (
                <div
                  key={st.t}
                  className="studio-card-inset p-3 space-y-1.5 font-mono text-xs tabular-nums"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[var(--teal)] truncate">
                      {st.token}
                    </span>
                    {idx < states.length - 1 && (
                      <ArrowRight className="w-3 h-3 text-[var(--muted)] shrink-0" />
                    )}
                  </div>
                  <div className="text-[var(--muted)]">x={st.x.toFixed(2)}</div>
                  <div className="text-[var(--muted)]">h_prev={st.prevH.toFixed(3)}</div>
                  <div className="pt-1 border-t border-[var(--line)] text-[var(--ink)]">
                    h_t = <strong>{st.h.toFixed(3)}</strong>
                  </div>
                  <div className="space-y-1 pt-0.5">
                    <div className="flex justify-between text-[10px] text-[var(--amber)]">
                      <span>BPTT Factor</span>
                      <span>{st.cumulativeGradFactor.toFixed(3)}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--amber)] transition-all duration-150"
                        style={{ width: `${Math.max(3, survivalPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-semibold">
            Forward Recurrence: h_t = tanh({wxh.toFixed(2)}·x_t + {whh.toFixed(2)}·h_{'{t-1}'} +{' '}
            {bias.toFixed(2)})
          </div>
          <div>
            Backward BPTT Chain: ∂h_{states.length - 1} / ∂h_0 = ∏ |W_hh|·(1 − h_t²) ={' '}
            <strong className="text-[var(--amber)]">{retention.t0Sensitivity.toFixed(5)}</strong>
          </div>
          <div>
            Mean Tanh Saturation (1 − f&apos;(z)): {(retention.meanSaturation * 100).toFixed(1)}%
          </div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)]">
          <div className="font-semibold text-[var(--ink)]">
            Regime Assessment: {retention.regime.toUpperCase()}
          </div>
          <div>
            {retention.regime === 'vanishing'
              ? 'Vanishing regime: |W_hh| < 0.65 or tanh saturation causes early-step memory and BPTT gradients to decay exponentially.'
              : retention.regime === 'exploding'
                ? 'Exploding gain regime: |W_hh| > 1.35 amplifies recurrent Jacobian factors across steps unless clipped or normalized.'
                : 'Balanced recurrence: hidden state preserves early signal across the sequence without exponential collapse.'}
          </div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Sequence Scenario
            </label>
            <select
              value={presetKey}
              onChange={(e) =>
                setPresetKey(e.target.value as keyof typeof RNN_SEQUENCE_PRESETS)
              }
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.entries(RNN_SEQUENCE_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setWhh(0.35)}
              className="btn-studio py-1.5 text-[11px] font-semibold"
            >
              Vanish (0.35)
            </button>
            <button
              type="button"
              onClick={() => setWhh(0.95)}
              className="btn-studio py-1.5 text-[11px] font-semibold"
            >
              Balanced (0.95)
            </button>
            <button
              type="button"
              onClick={() => setWhh(1.65)}
              className="btn-studio py-1.5 text-[11px] font-semibold"
            >
              Explode (1.65)
            </button>
          </div>

          <SliderRow
            label="Recurrent Weight W_hh"
            value={whh}
            min={-1.8}
            max={1.8}
            step={0.05}
            onChange={setWhh}
          />
          <SliderRow
            label="Input Weight W_xh"
            value={wxh}
            min={-2.0}
            max={2.0}
            step={0.1}
            onChange={setWxh}
          />
          <SliderRow label="Bias b" value={bias} min={-1.0} max={1.0} step={0.1} onChange={setBias} />
        </div>
      }
    />
  );
};

export const TransformerAttentionLab: React.FC<ArchLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [sentence, setSentence] = useState('Neural networks attend relevant context');
  const [causalMask, setCausalMask] = useState(false);
  const [headIndex, setHeadIndex] = useState(0);
  const [temperature, setTemperature] = useState(1.0);
  const [qWeightScale, setQWeightScale] = useState(1.2);
  const [selectedPair, setSelectedPair] = useState<{ q: number; k: number }>({ q: 1, k: 0 });

  const attn = useMemo(
    () => runSelfAttention(sentence, causalMask, headIndex, temperature, qWeightScale),
    [sentence, causalMask, headIndex, temperature, qWeightScale]
  );

  const headStats = useMemo(() => computeAttentionHeadStats(attn), [attn]);
  const multiHeads = useMemo(
    () => runMultiHeadAttention(sentence, causalMask, temperature, 3, qWeightScale),
    [sentence, causalMask, temperature, qWeightScale]
  );

  const safeQ = Math.min(selectedPair.q, attn.tokens.length - 1);
  const safeK = Math.min(selectedPair.k, attn.tokens.length - 1);
  const selectedQueryStat = headStats[safeQ];

  useEffect(() => {
    if (causalMask) {
      onValidationPass?.('attention-causal-mask');
    }
  }, [causalMask, onValidationPass]);

  useEffect(() => {
    onSnapshotChange({
      labId: 'transformer-lab',
      title: 'Transformer Self-Attention Laboratory',
      selectedComponent: `Q[${attn.tokens[safeQ]}] → K[${attn.tokens[safeK]}]`,
      summaryMetrics: {
        Tokens: attn.tokens.length,
        Head: `Head ${headIndex + 1}`,
        CausalMask: causalMask ? 'ON' : 'OFF',
        Weight: (attn.attentionWeights[safeQ]?.[safeK] ?? 0).toFixed(3),
      },
    });
  }, [attn, safeQ, safeK, headIndex, causalMask, onSnapshotChange]);

  const tokenCount = attn.tokens.length;
  const arcW = 460;
  const tokenX = (idx: number) =>
    tokenCount === 1 ? arcW / 2 : 44 + (idx / (tokenCount - 1)) * (arcW - 88);

  return (
    <LabShell
      title="Level 11C · Transformer Self-Attention Laboratory"
      subtitle="Inspect Q/K/V dot-product attention heatmaps, token routing arcs, head entropy, and causal decoder masking"
      selectedComponent={`${attn.tokens[safeQ]} → ${attn.tokens[safeK]}`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            Query <strong className="text-[var(--ink)]">&quot;{attn.tokens[safeQ]}&quot;</strong> peaks on Key{' '}
            <strong className="text-[var(--teal)]">&quot;{selectedQueryStat?.topKeyToken}&quot;</strong> (
            {((selectedQueryStat?.topWeight ?? 0) * 100).toFixed(1)}%)
          </span>
          <span className="font-mono tabular-nums text-[var(--muted)]">
            Entropy H = <strong className="text-[var(--ink)]">{selectedQueryStat?.entropyBits.toFixed(2)} bits</strong> ·{' '}
            {causalMask ? 'CAUSAL MASK ON' : 'BIDIRECTIONAL'}
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          {/* Attention Arc Routing Diagram for Selected Query */}
          <svg
            viewBox={`0 0 ${arcW} 112`}
            className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
          >
            {attn.tokens.map((tok, j) => {
              const w = attn.attentionWeights[safeQ]?.[j] ?? 0;
              const isMasked = causalMask && j > safeQ;
              const xQ = tokenX(safeQ);
              const xK = tokenX(j);
              const midX = (xQ + xK) / 2;
              const arcY = 82 - Math.abs(xQ - xK) * 0.24 - 16;
              return (
                <g key={`arc-${j}`}>
                  {!isMasked && (
                    <path
                      d={`M ${xQ} 78 Q ${midX} ${Math.max(12, arcY)} ${xK} 78`}
                      fill="none"
                      stroke={j === safeK ? 'var(--amber)' : 'var(--teal)'}
                      strokeOpacity={Math.max(0.18, w)}
                      strokeWidth={Math.max(1, w * 7)}
                    />
                  )}
                  <circle
                    cx={xK}
                    cy={82}
                    r={j === safeQ ? 7 : 5}
                    fill={
                      j === safeQ
                        ? 'var(--amber)'
                        : isMasked
                          ? 'var(--line-strong)'
                          : 'var(--teal)'
                    }
                  />
                  <text
                    x={xK}
                    y={101}
                    textAnchor="middle"
                    style={{
                      fill: isMasked ? 'var(--muted)' : 'var(--ink)',
                    }}
                    className="text-[10px] font-mono font-semibold"
                  >
                    {tok}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Attention Weight Matrix */}
          <div className="overflow-x-auto">
            <table className="border-collapse font-mono text-xs tabular-nums">
              <thead>
                <tr>
                  <th className="p-1.5 text-left text-[var(--muted)]">Query ↓ / Key →</th>
                  {attn.tokens.map((tok, j) => (
                    <th key={j} className="p-1.5 text-center font-semibold text-[var(--ink-2)]">
                      {tok}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {attn.tokens.map((qTok, i) => (
                  <tr key={i}>
                    <td className="p-1.5 font-semibold text-[var(--ink-2)]">{qTok}</td>
                    {attn.attentionWeights[i].map((w, j) => {
                      const isMasked = causalMask && j > i;
                      const isSelected = i === safeQ && j === safeK;
                      return (
                        <td key={j} className="p-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedPair({ q: i, k: j })}
                            style={{
                              backgroundColor: isMasked
                                ? 'var(--card-2)'
                                : `rgba(29, 112, 102, ${0.08 + w * 0.82})`,
                            }}
                            className={`w-14 h-9 rounded-md text-center border transition-colors ${
                              isSelected
                                ? 'border-[var(--ink)] ring-2 ring-[var(--amber)] font-bold'
                                : 'border-[var(--line)]'
                            } ${
                              isMasked
                                ? 'text-[var(--muted)]'
                                : w > 0.42
                                  ? 'text-white font-semibold'
                                  : 'text-[var(--ink)]'
                            }`}
                          >
                            {isMasked ? '—' : w.toFixed(2)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-semibold">
            Attention(Q, K, V) = softmax((Q·Kᵀ) / (√d_k · τ)) · V
          </div>
          <div>
            Pair: Query &quot;{attn.tokens[safeQ]}&quot; · Key &quot;{attn.tokens[safeK]}&quot; (d_k = 4, τ ={' '}
            {temperature.toFixed(1)})
          </div>
          <div>Q[{safeQ}] = [{attn.Q[safeQ].map((v) => v.toFixed(2)).join(', ')}]</div>
          <div>K[{safeK}] = [{attn.K[safeK].map((v) => v.toFixed(2)).join(', ')}]</div>
          <div>
            Scaled Score = {attn.rawScores[safeQ]?.[safeK]?.toFixed(4)} → Softmax Weight ={' '}
            <strong className="text-[var(--teal)]">
              {attn.attentionWeights[safeQ]?.[safeK]?.toFixed(4)}
            </strong>
          </div>
        </div>
      }
      computationalView={
        <div className="space-y-3 font-mono text-xs tabular-nums">
          <div className="studio-card-inset p-4 space-y-1.5 text-[var(--ink-2)]">
            <div className="text-[var(--ink)] font-semibold">
              Tensor Shapes · T={attn.tokens.length}, d_model=4
            </div>
            <div>
              Q, K, V: ({attn.tokens.length}, 4) · Attention Matrix: ({attn.tokens.length},{' '}
              {attn.tokens.length})
            </div>
            <div>
              Output[&quot;{attn.tokens[safeQ]}&quot;] = [
              {attn.outputs[safeQ]?.map((v) => v.toFixed(3)).join(', ')}]
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {multiHeads.map((hAttn, hIdx) => {
              const row = hAttn.attentionWeights[safeQ] ?? [];
              let bestIdx = 0;
              row.forEach((val, idx) => {
                if (val > (row[bestIdx] ?? -1)) bestIdx = idx;
              });
              return (
                <div key={hIdx} className="studio-card-inset p-3">
                  <div className="font-bold text-[var(--teal)]">Head {hIdx + 1} Focus</div>
                  <div className="text-[var(--ink)] mt-1">
                    → &quot;{hAttn.tokens[bestIdx]}&quot; ({((row[bestIdx] ?? 0) * 100).toFixed(0)}%)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Input Sequence (max 8 tokens)
            </label>
            <input
              type="text"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[
                'Neural networks attend relevant context',
                'The decoder predicts next token',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setSentence(sample)}
                  className="btn-studio px-2 py-1 text-[10px]"
                >
                  {sample.split(' ').slice(0, 3).join(' ')}…
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--ink-2)]">Causal Decoder Mask</span>
            <button
              type="button"
              onClick={() => setCausalMask((m) => !m)}
              className={`px-3 py-1 font-mono text-xs ${
                causalMask ? 'btn-pop' : 'btn-studio'
              }`}
            >
              {causalMask ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Attention Head
            </label>
            <div className="flex gap-1.5">
              {[0, 1, 2].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => {
                    setHeadIndex(h);
                    setQWeightScale(h === 0 ? 1.2 : h === 1 ? 0.9 : 1.4);
                  }}
                  className={`flex-1 py-1.5 text-xs font-mono ${
                    headIndex === h ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  Head {h + 1}
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Query Weight Scale W_Q"
            value={qWeightScale}
            min={0.2}
            max={2.0}
            step={0.1}
            onChange={setQWeightScale}
          />

          <SliderRow
            label="Softmax Temperature τ"
            value={temperature}
            min={0.3}
            max={2.5}
            step={0.1}
            onChange={setTemperature}
          />
        </div>
      }
    />
  );
};

interface PythonTrainResponse {
  executionEnvironment: string;
  pythonVersion: string;
  torchAvailable: boolean;
  runtimeNote: string;
  dataset: string;
  architecture: number[];
  activation?: string;
  paramCount: number;
  optimizer: string;
  learningRate: number;
  epochs: number;
  seed: number;
  durationMs: number;
  finalTrainLoss: number;
  finalValLoss: number;
  finalTrainAcc: number;
  finalValAcc: number;
  stdout: string;
  checkpoint: {
    format?: string;
    arch?: number[];
    activation?: string;
    W1: number[][];
    b1: number[];
    W2: number[][];
    b2: number[];
  };
}

export const PythonCodingLab: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}> = ({ onSnapshotChange, onValidationPass }) => {
  const [projectId, setProjectId] = useState<ProjectId>('xor-mlp');
  const [xorHidden, setXorHidden] = useState(4);
  const [servePrecision, setServePrecision] = useState<'fp32' | 'fp16' | 'int8' | 'int4'>('int4');
  const [copiedSide, setCopiedSide] = useState<'numpy' | 'pytorch' | 'checkpoint' | null>(null);
  const [runReport, setRunReport] = useState<ProjectRunReport | null>(null);

  // Real Server-Side Python Training State
  const [pyDataset, setPyDataset] = useState<'xor' | 'circle' | 'moons'>('xor');
  const [pyHidden, setPyHidden] = useState(6);
  const [pyActivation, setPyActivation] = useState<'tanh' | 'relu' | 'sigmoid'>('tanh');
  const [pyEpochs, setPyEpochs] = useState(45);
  const [pyOpt, setPyOpt] = useState<'adam' | 'sgd'>('adam');
  const [pyLr, setPyLr] = useState(0.08);
  const [pyLoading, setPyLoading] = useState(false);
  const [pyError, setPyError] = useState<string | null>(null);
  const [pyResult, setPyResult] = useState<PythonTrainResponse | null>(null);
  const [probeX1, setProbeX1] = useState(0.9);
  const [probeX2, setProbeX2] = useState(-0.9);

  const checkpointPred = useMemo(() => {
    if (!pyResult?.checkpoint?.W1 || !pyResult?.checkpoint?.W2) return null;
    const { W1, b1, W2, b2, activation = 'tanh' } = pyResult.checkpoint;
    const sig = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    const hiddenActs = W1.map((row, idx) => {
      const z = row[0] * probeX1 + row[1] * probeX2 + (b1[idx] ?? 0);
      if (activation === 'relu') return Math.max(0, z);
      if (activation === 'sigmoid') return sig(z);
      return Math.tanh(z);
    });
    const zOut = hiddenActs.reduce((acc, h, idx) => acc + h * (W2[0]?.[idx] ?? 0), b2[0] ?? 0);
    return sig(zOut);
  }, [pyResult, probeX1, probeX2]);

  const activeProject =
    PYTHON_ENGINEERING_PROJECTS.find((p) => p.id === projectId) ?? PYTHON_ENGINEERING_PROJECTS[0];

  const handleRunProject = () => {
    const report = runProjectSuite(projectId, {
      hiddenUnits: xorHidden,
      precision: servePrecision,
    });
    setRunReport(report);
    if (report.passedAll) {
      onValidationPass?.();
    }
  };

  const handleRunServerPython = async () => {
    setPyLoading(true);
    setPyError(null);
    try {
      const resp = await fetch('/api/python/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset: pyDataset,
          hiddenUnits: pyHidden,
          activation: pyActivation,
          epochs: pyEpochs,
          optimizer: pyOpt,
          learningRate: pyLr,
          seed: 42,
        }),
      });
      const json = (await resp.json()) as PythonTrainResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || 'Server Python execution failed.');
      }
      setPyResult(json);
      if (json.finalValAcc >= 0.8) {
        onValidationPass?.();
      }
    } catch (err: unknown) {
      setPyError(err instanceof Error ? err.message : 'Unable to reach Python worker.');
    } finally {
      setPyLoading(false);
    }
  };

  const handleCopy = (side: 'numpy' | 'pytorch' | 'checkpoint', code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedSide(side);
    window.setTimeout(() => setCopiedSide(null), 1500);
  };

  useEffect(() => {
    onSnapshotChange({
      labId: 'python-lab',
      title: 'Python Engineering: Practical Projects & Server Training',
      selectedComponent: activeProject.title,
      summaryMetrics: {
        Project: activeProject.levelTag,
        BrowserStatus: runReport
          ? `${runReport.assertions.filter((a) => a.passed).length}/${runReport.assertions.length} Passed`
          : 'Ready',
        ServerPython: pyResult
          ? `${(pyResult.finalValAcc * 100).toFixed(1)}% (${pyResult.durationMs}ms)`
          : 'Idle',
      },
    });
  }, [activeProject.title, activeProject.levelTag, runReport, pyResult, onSnapshotChange]);

  return (
    <LabShell
      title="Level 12 · Python Engineering & Real Server Model Training"
      subtitle="Compare explicit NumPy tensor code with production PyTorch modules, run browser verification suites, or execute real isolated Python training loops on the server"
      selectedComponent={activeProject.title}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {PYTHON_ENGINEERING_PROJECTS.map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => {
                  setProjectId(proj.id);
                  setRunReport(null);
                }}
                className={`px-2.5 py-1 text-xs font-semibold ${
                  projectId === proj.id ? 'btn-pop' : 'btn-studio'
                }`}
              >
                {proj.levelTag}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRunProject}
              className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Run Live Project Benchmark
            </button>
            <button
              type="button"
              onClick={handleRunServerPython}
              disabled={pyLoading}
              className="btn-studio border-[var(--teal)] text-[var(--teal)] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {pyLoading ? 'Executing Python Worker…' : 'Execute Real Server Python Training'}
            </button>
          </div>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div className="studio-card-inset p-3.5 space-y-1">
            <div className="text-xs font-display font-bold text-[var(--ink)]">
              {activeProject.title}
            </div>
            <p className="text-xs text-[var(--ink-2)] leading-relaxed">{activeProject.objective}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="studio-card-inset overflow-hidden">
              <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                <span className="text-xs font-display font-bold text-[var(--ink)]">
                  From-Scratch (NumPy)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('numpy', activeProject.numpyCode)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {copiedSide === 'numpy' ? (
                    <Check className="w-3 h-3 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedSide === 'numpy' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed text-[var(--ink-2)]">
                {activeProject.numpyCode}
              </pre>
            </div>

            <div className="studio-card-inset overflow-hidden">
              <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                <span className="text-xs font-display font-bold text-[var(--ink)]">
                  Production Equivalent (PyTorch)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('pytorch', activeProject.pytorchCode)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {copiedSide === 'pytorch' ? (
                    <Check className="w-3 h-3 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedSide === 'pytorch' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed text-[var(--ink-2)]">
                {activeProject.pytorchCode}
              </pre>
            </div>
          </div>

          {runReport && (
            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-display font-bold ${
                    runReport.passedAll ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                  }`}
                >
                  {runReport.passedAll ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  [BROWSER SIMULATION] · {runReport.summary}
                </span>
                <span className="font-mono tabular-nums text-[var(--muted)]">
                  {runReport.durationMs.toFixed(1)} ms
                </span>
              </div>
              {runReport.assertions.map((a) => (
                <div
                  key={a.name}
                  className="studio-card-inset flex flex-wrap items-center justify-between gap-2 p-2.5 text-xs"
                >
                  <span
                    className={`inline-flex items-center gap-2 font-semibold ${
                      a.passed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                    }`}
                  >
                    {a.passed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    {a.name}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--muted)]">
                    Target: {a.expected} · Measured:{' '}
                    <strong className="text-[var(--ink)]">{a.measured}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          {pyError && (
            <div className="studio-card-inset p-3 text-xs text-[var(--amber)] border-[var(--amber)]">
              Server Python Worker Error: {pyError}
            </div>
          )}

          {pyResult && (
            <div className="studio-card-inset p-4 space-y-3 border-[var(--teal)]/60 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--teal)]">
                  [{pyResult.executionEnvironment}] · {pyResult.runtimeNote}
                </span>
                <span className="font-mono tabular-nums text-[var(--muted)]">
                  {pyResult.durationMs.toFixed(1)} ms wall clock
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
                <div className="p-2.5 rounded bg-[var(--paper)] border border-[var(--line)]">
                  <div className="text-[var(--muted)]">Train Loss</div>
                  <div className="font-bold text-[var(--ink)]">{pyResult.finalTrainLoss.toFixed(4)}</div>
                </div>
                <div className="p-2.5 rounded bg-[var(--paper)] border border-[var(--line)]">
                  <div className="text-[var(--muted)]">Val Loss</div>
                  <div className="font-bold text-[var(--ink)]">{pyResult.finalValLoss.toFixed(4)}</div>
                </div>
                <div className="p-2.5 rounded bg-[var(--paper)] border border-[var(--line)]">
                  <div className="text-[var(--muted)]">Val Accuracy</div>
                  <div className="font-bold text-[var(--emerald)]">{(pyResult.finalValAcc * 100).toFixed(1)}%</div>
                </div>
                <div className="p-2.5 rounded bg-[var(--paper)] border border-[var(--line)]">
                  <div className="text-[var(--muted)]">Parameters</div>
                  <div className="font-bold text-[var(--ink)]">{pyResult.paramCount}</div>
                </div>
              </div>
              <pre className="p-3 rounded bg-[var(--paper)] border border-[var(--line)] font-mono text-[11px] overflow-x-auto text-[var(--ink-2)]">
                {pyResult.stdout}
              </pre>
              {checkpointPred !== null && (
                <div className="p-3 rounded bg-[var(--paper)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono text-[11px] text-[var(--ink)]">
                    Checkpoint Probe x=[{probeX1.toFixed(1)}, {probeX2.toFixed(1)}] →{' '}
                    <strong className="text-[var(--teal)]">
                      ŷ = {checkpointPred.toFixed(4)} (Class {checkpointPred >= 0.5 ? 1 : 0})
                    </strong>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <label className="text-[var(--muted)]">
                      x₁{' '}
                      <input
                        type="number"
                        step={0.2}
                        value={probeX1}
                        onChange={(e) => setProbeX1(parseFloat(e.target.value) || 0)}
                        className="w-14 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                      />
                    </label>
                    <label className="text-[var(--muted)]">
                      x₂{' '}
                      <input
                        type="number"
                        step={0.2}
                        value={probeX2}
                        onChange={(e) => setProbeX2(parseFloat(e.target.value) || 0)}
                        className="w-14 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                      />
                    </label>
                  </div>
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleCopy('checkpoint', JSON.stringify(pyResult.checkpoint, null, 2))}
                  className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono"
                >
                  {copiedSide === 'checkpoint' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedSide === 'checkpoint' ? 'Copied Checkpoint JSON' : 'Copy Trained Checkpoint JSON'}
                </button>
              </div>
            </div>
          )}
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 text-xs space-y-3 text-[var(--ink-2)]">
          <div>
            <div className="font-display font-bold text-[var(--ink)] mb-1">
              Engineering Deliverable Checklist
            </div>
            <ul className="list-disc list-inside space-y-1">
              {activeProject.deliverableChecklist.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="pt-2 border-t border-[var(--line)]">
            <div className="font-display font-bold text-[var(--amber)] mb-1">
              Common Engineering Trap
            </div>
            <p className="leading-relaxed">{activeProject.engineeringTrap}</p>
          </div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)]">
          <div className="font-bold text-[var(--ink)]">What PyTorch Automates Over Scratch NumPy</div>
          <p className="leading-relaxed">
            1. <strong>Parameter Registration:</strong> nn.Module tracks weights/biases across nested layers automatically.
            <br />
            2. <strong>Reverse-Mode Autograd:</strong> Records forward graph ops and evaluates chain-rule Jacobians via .backward().
            <br />
            3. <strong>Fused Kernels:</strong> Dispatches batched BLAS, cuDNN Conv2d, and FlashAttention kernels on accelerators.
          </p>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div>
            <div className="text-xs font-semibold text-[var(--muted)] mb-1.5">
              Practical Project Selector
            </div>
            <div className="space-y-1.5">
              {PYTHON_ENGINEERING_PROJECTS.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    setProjectId(proj.id);
                    setRunReport(null);
                  }}
                  className={`w-full text-left px-2.5 py-2 text-xs transition-colors ${
                    projectId === proj.id ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  <div className="font-semibold truncate">{proj.title}</div>
                  <div className="text-[11px] font-mono text-[var(--muted)]">{proj.levelTag}</div>
                </button>
              ))}
            </div>
          </div>

          {projectId === 'xor-mlp' && (
            <SliderRow
              label="XOR Hidden Units"
              value={xorHidden}
              min={2}
              max={6}
              step={1}
              onChange={setXorHidden}
            />
          )}

          {projectId === 'quantized-serving' && (
            <div>
              <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
                Benchmark Precision
              </label>
              <div className="grid grid-cols-4 gap-1">
                {(['fp32', 'fp16', 'int8', 'int4'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setServePrecision(p)}
                    className={`py-1 text-xs font-mono ${
                      servePrecision === p ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--line)] space-y-2.5 text-xs">
            <div className="font-display font-bold text-[var(--teal)]">
              Isolated Python Training Config
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={pyDataset}
                onChange={(e) => setPyDataset(e.target.value as 'xor' | 'circle' | 'moons')}
                className="px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                <option value="xor">XOR</option>
                <option value="circle">Circle</option>
                <option value="moons">Moons</option>
              </select>
              <select
                value={pyActivation}
                onChange={(e) => setPyActivation(e.target.value as 'tanh' | 'relu' | 'sigmoid')}
                className="px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                <option value="tanh">Tanh</option>
                <option value="relu">ReLU</option>
                <option value="sigmoid">Sigmoid</option>
              </select>
              <select
                value={pyOpt}
                onChange={(e) => setPyOpt(e.target.value as 'adam' | 'sgd')}
                className="px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                <option value="adam">Adam</option>
                <option value="sgd">SGD</option>
              </select>
            </div>
            <SliderRow label="Server Hidden Units" value={pyHidden} min={2} max={14} step={1} onChange={setPyHidden} />
            <SliderRow label="Server Epochs" value={pyEpochs} min={10} max={120} step={5} onChange={setPyEpochs} />
            <SliderRow label="Server Learning Rate" value={pyLr} min={0.01} max={0.3} step={0.01} onChange={setPyLr} />
          </div>
        </div>
      }
    />
  );
};

export const SystemsAndMlopsLab: React.FC<{
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (
    type: 'systems-latency-budget' | 'mlops-drift-rollback' | 'exploration-complete'
  ) => void;
}> = ({ onSnapshotChange, onValidationPass }) => {
  const [subTab, setSubTab] = useState<'systems' | 'mlops' | 'deploy'>('systems');
  const [hardwareId, setHardwareId] = useState<HardwareTargetId>('edge-npu');
  const [layers, setLayers] = useState(12);
  const [hiddenWidth, setHiddenWidth] = useState(512);
  const [seqLength, setSeqLength] = useState(128);
  const [batchSize, setBatchSize] = useState(8);
  const [precision, setPrecision] = useState<'fp32' | 'fp16' | 'int8' | 'int4'>('fp32');
  const [pruningRatio, setPruningRatio] = useState(0);
  const [loraRank, setLoraRank] = useState(0);
  const latencyBudgetMs = 20;

  const [driftShift, setDriftShift] = useState(0.12);
  const [conceptShift, setConceptShift] = useState(0.04);
  const [trafficRps, setTrafficRps] = useState(90);
  const [batchWindowMs, setBatchWindowMs] = useState(3);
  const [canaryTraffic, setCanaryTraffic] = useState(10);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [checkedGates, setCheckedGates] = useState<Record<string, boolean>>({
    onnx: true,
    scaler: true,
    schema: true,
    drift: false,
    rollback: false,
  });

  const hwReport = useMemo(
    () =>
      analyzeHardwareDeployment({
        hardwareId,
        layers,
        hiddenWidth,
        seqLength,
        batchSize,
        precision,
        pruningRatio,
        loraRank,
        latencyBudgetMs,
      }),
    [hardwareId, layers, hiddenWidth, seqLength, batchSize, precision, pruningRatio, loraRank]
  );

  const deployedCandidateLatencyMs = hwReport.fitsBudget ? hwReport.estimatedLatencyMs : 10.5;

  const canary = useMemo(
    () =>
      simulateProductionCanary({
        driftSeverity: driftShift,
        conceptShift,
        trafficRps,
        batchWindowMs,
        canarySharePct: canaryTraffic,
        modelLatencyMs: deployedCandidateLatencyMs,
      }),
    [driftShift, conceptShift, trafficRps, batchWindowMs, canaryTraffic, deployedCandidateLatencyMs]
  );

  const manifestText = useMemo(
    () =>
      generateDeploymentArtifact({
        hardwareId,
        precision,
        canarySharePct: canaryTraffic,
        p99LimitMs: 20,
        psiLimit: 0.25,
      }),
    [hardwareId, precision, canaryTraffic]
  );

  useEffect(() => {
    if (hwReport.fitsBudget && layers >= 8) {
      onValidationPass?.('systems-latency-budget');
    }
  }, [hwReport.fitsBudget, layers, onValidationPass]);

  useEffect(() => {
    if (subTab === 'mlops' && canary.gateDecision === 'ROLLBACK') {
      onValidationPass?.('mlops-drift-rollback');
    }
  }, [subTab, canary.gateDecision, onValidationPass]);

  useEffect(() => {
    const keepRatio = Math.max(0.1, 1 - pruningRatio);
    const sysLayers = Array.from({ length: layers }, (_, idx) => ({
      id: `sys-l${idx + 1}`,
      label: `Serving Block L${idx + 1}`,
      inFeatures: hiddenWidth,
      outFeatures: hiddenWidth,
      activation: 'gelu' as const,
      residual: true,
      connections: Math.round(hiddenWidth * hiddenWidth * keepRatio),
    }));
    onSnapshotChange({
      labId: 'systems-mlops',
      title: 'Systems Optimization & MLOps Lab',
      selectedComponent:
        subTab === 'systems'
          ? `${hwReport.hardware.name} · ${precision.toUpperCase()}`
          : subTab === 'mlops'
            ? `Canary Gate (${canary.gateDecision})`
            : 'Production Deployment Manifest',
      summaryMetrics:
        subTab === 'systems'
          ? {
              Params: `${hwReport.baseProfile.paramsMillions.toFixed(1)}M`,
              VRAM: `${(hwReport.baseProfile.totalMemoryMB + hwReport.kvCacheMB).toFixed(0)} MB`,
              Latency: `${hwReport.estimatedLatencyMs.toFixed(1)} ms`,
              Regime: hwReport.bottleneck,
            }
          : subTab === 'mlops'
            ? {
                PSI: canary.psi.toFixed(3),
                p99_Latency: `${canary.p99LatencyMs.toFixed(1)} ms`,
                CanaryAcc: `${canary.canaryAccPct.toFixed(1)}%`,
                GateStatus: canary.gateDecision,
              }
            : {
                Target: hwReport.hardware.name,
                Artifact: `ONNX-${precision.toUpperCase()}`,
                CanaryShare: `${canaryTraffic}%`,
                Checklist: `${Object.values(checkedGates).filter(Boolean).length}/5 Ready`,
              },
      architectureLayers: sysLayers,
      architectureTopology: `${layers}L × d=${hiddenWidth}${pruningRatio > 0 ? ` (${Math.round(pruningRatio * 100)}% pruned)` : ''}`,
    });
  }, [subTab, hwReport, precision, layers, hiddenWidth, pruningRatio, canary, canaryTraffic, checkedGates, onSnapshotChange]);

  const totalMemForBar = Math.max(
    1,
    hwReport.weightsMB + hwReport.activationsAndOptMB + hwReport.kvCacheMB
  );

  return (
    <LabShell
      title="Levels 13 & 14 · Advanced Systems, Deployment & MLOps"
      subtitle="Profile hardware roofline bottlenecks, simulate canary p99 latency & PSI drift rollbacks, and export serving configs"
      selectedComponent={
        subTab === 'systems'
          ? `${precision.toUpperCase()} · ${hwReport.bottleneck}`
          : subTab === 'mlops'
            ? `Canary · ${canary.gateDecision}`
            : 'Deployment Manifest'
      }
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('systems')}
              className={`px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                subTab === 'systems' ? 'btn-pop' : 'btn-studio'
              }`}
            >
              01. Hardware &amp; Roofline
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('mlops');
                onValidationPass?.('exploration-complete');
              }}
              className={`px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                subTab === 'mlops' ? 'btn-pop' : 'btn-studio'
              }`}
            >
              02. Canary &amp; Drift Gate
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('deploy');
                onValidationPass?.('exploration-complete');
              }}
              className={`px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                subTab === 'deploy' ? 'btn-pop' : 'btn-studio'
              }`}
            >
              03. Serving Artifact
            </button>
          </div>
          {subTab === 'systems' && (
            <span
              className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                hwReport.fitsBudget ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
              }`}
            >
              {hwReport.fitsBudget ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {hwReport.fitsBudget
                ? 'Within 20ms SLA Budget'
                : `Exceeds 20ms SLA (${hwReport.estimatedLatencyMs.toFixed(1)}ms)`}
            </span>
          )}
          {subTab === 'mlops' && (
            <span
              className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                canary.gateDecision === 'PROMOTE'
                  ? 'text-[var(--emerald)]'
                  : 'text-[var(--amber)]'
              }`}
            >
              {canary.gateDecision === 'PROMOTE' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {canary.gateDecision === 'PROMOTE'
                ? '● NOMINAL · PROMOTE'
                : canary.gateDecision === 'HOLD'
                  ? '▲ ELEVATED · HOLD'
                  : '■ ROLLBACK TRIGGERED'}
            </span>
          )}
        </div>
      }
      visualView={
        subTab === 'systems' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Active Parameters</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {hwReport.baseProfile.paramsMillions.toFixed(2)}M
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  LoRA train: {hwReport.loraTrainablePct.toFixed(1)}%
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Estimated Latency</div>
                <div
                  className={`text-lg font-bold mt-1 ${
                    hwReport.fitsBudget ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                  }`}
                >
                  {hwReport.estimatedLatencyMs.toFixed(1)} ms
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  {hwReport.throughputSamplesPerSec.toFixed(0)} req/s
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Roofline Regime</div>
                <div className="text-sm font-bold text-[var(--teal)] mt-1.5 uppercase">
                  {hwReport.bottleneck}
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  AI {hwReport.arithmeticIntensity.toFixed(1)} vs {hwReport.ridgePoint.toFixed(0)} F/B
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Weight Memory</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {hwReport.weightsMB.toFixed(1)} MB
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">KV + Activations</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {(hwReport.activationsAndOptMB + hwReport.kvCacheMB).toFixed(1)} MB
                </div>
              </div>
              <div className="studio-card-inset p-3.5">
                <div className="text-[var(--muted)]">Fidelity Retention</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {hwReport.fidelityRetentionPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Memory Composition & Accelerator Cap Bar */}
            <div className="studio-card-inset p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                <span className="font-display font-bold text-[var(--ink)]">
                  VRAM Allocation Breakdown ({hwReport.hardware.name})
                </span>
                <span className={hwReport.fitsVramCap ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'}>
                  {(hwReport.baseProfile.totalMemoryMB + hwReport.kvCacheMB).toFixed(1)} MB /{' '}
                  {hwReport.hardware.vramCapMB} MB cap
                </span>
              </div>
              <div className="h-3 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden flex">
                <div
                  className="h-full bg-[var(--teal)]"
                  style={{ width: `${(hwReport.weightsMB / totalMemForBar) * 100}%` }}
                  title="Weights"
                />
                <div
                  className="h-full bg-[var(--amber)]"
                  style={{ width: `${(hwReport.activationsAndOptMB / totalMemForBar) * 100}%` }}
                  title="Activations & Optimizer States"
                />
                <div
                  className="h-full bg-[var(--violet)]"
                  style={{ width: `${(hwReport.kvCacheMB / totalMemForBar) * 100}%` }}
                  title="KV Cache"
                />
              </div>
              <div className="flex flex-wrap gap-4 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                <span>Weights: {hwReport.weightsMB.toFixed(1)} MB</span>
                <span>Activations/Opt: {hwReport.activationsAndOptMB.toFixed(1)} MB</span>
                <span>KV Cache: {hwReport.kvCacheMB.toFixed(1)} MB</span>
              </div>
            </div>
          </div>
        ) : subTab === 'mlops' ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">PSI Drift Score</div>
                <div
                  className={`text-lg font-bold mt-1 ${
                    canary.psi > 0.25 ? 'text-[var(--amber)]' : 'text-[var(--emerald)]'
                  }`}
                >
                  {canary.psi.toFixed(3)}
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">p99 Latency</div>
                <div
                  className={`text-lg font-bold mt-1 ${
                    canary.p99LatencyMs > 20 ? 'text-[var(--amber)]' : 'text-[var(--emerald)]'
                  }`}
                >
                  {canary.p99LatencyMs.toFixed(1)} ms
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Canary Acc</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {canary.canaryAccPct.toFixed(1)}%
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Live Canary Share</div>
                <div className="text-lg font-bold text-[var(--ink)] mt-1">
                  {canary.routedCanaryPct}%
                </div>
              </div>
            </div>

            <div className="studio-card-inset p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-[var(--ink)]">
                  5-Bin Feature Histogram (Train Baseline vs Live Traffic)
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  p50 {canary.p50LatencyMs.toFixed(1)}ms · p95 {canary.p95LatencyMs.toFixed(1)}ms
                </span>
              </div>
              {canary.bins.map((bin) => (
                <div key={bin.label} className="space-y-1 font-mono tabular-nums text-[var(--ink-2)]">
                  <div className="flex justify-between text-[11px]">
                    <span>{bin.label}</span>
                    <span>
                      Train {bin.trainPct.toFixed(0)}% vs Live {bin.livePct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--teal)]"
                      style={{ width: `${Math.min(100, bin.livePct * 1.6)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="studio-card-inset p-3 space-y-1">
              <div className="font-display font-bold text-[var(--ink)]">
                Automated Release Gate Decision: {canary.gateDecision}
              </div>
              <ul className="list-disc list-inside text-[var(--ink-2)] space-y-0.5">
                {canary.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">
                Production Readiness Checklist
              </div>
              {[
                { key: 'onnx', label: `Export quantized ${precision.toUpperCase()} ONNX graph and freeze weights` },
                { key: 'scaler', label: 'Bundle deterministic feature normalization inside serving container' },
                { key: 'schema', label: 'Enforce strict Pydantic input dimension & NaN/Inf schema guard' },
                { key: 'drift', label: 'Enable 5-bin PSI input histogram logging against training baseline' },
                { key: 'rollback', label: 'Attach automated rollback hook when p99 > 20ms or PSI > 0.25' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 cursor-pointer text-[var(--ink-2)]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedGates[item.key])}
                    onChange={(e) =>
                      setCheckedGates((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="accent-[var(--teal)]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <div className="studio-card-inset overflow-hidden">
              <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                <span className="font-display font-bold text-[var(--ink)]">
                  Serving Manifest &amp; FastAPI Canary Guard
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(manifestText).catch(() => {});
                    }
                    setCopiedManifest(true);
                    window.setTimeout(() => setCopiedManifest(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
                >
                  {copiedManifest ? (
                    <Check className="w-3 h-3 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedManifest ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3.5 font-mono text-xs overflow-x-auto leading-relaxed text-[var(--ink-2)]">
                {manifestText}
              </pre>
            </div>
          </div>
        )
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          {subTab === 'systems' ? (
            <>
              <div>
                Arithmetic Intensity = FLOPs / BytesMoved ={' '}
                <strong className="text-[var(--ink)]">
                  {hwReport.arithmeticIntensity.toFixed(2)} FLOP/Byte
                </strong>{' '}
                (Ridge = {hwReport.ridgePoint.toFixed(1)})
              </div>
              <div>
                Weight VRAM = ActiveParams × Bytes({precision.toUpperCase()}) ={' '}
                {hwReport.weightsMB.toFixed(2)} MB · KV Cache = {hwReport.kvCacheMB.toFixed(2)} MB
              </div>
              <div>
                Fidelity = 100% − Δ_prec({precision.toUpperCase()}) − 6.5·({pruningRatio.toFixed(1)})^1.8 ={' '}
                <strong className="text-[var(--ink)]">
                  {hwReport.fidelityRetentionPct.toFixed(1)}%
                </strong>
              </div>
              <div>
                LoRA Rank r ={' '}
                {loraRank === 0
                  ? 'Disabled (100% weights trainable)'
                  : `${loraRank} (${hwReport.loraTrainablePct.toFixed(1)}% adapter trainable)`}
              </div>
            </>
          ) : (
            <>
              <div>
                PSI = Σ (P_live − P_train)·ln(P_live / P_train) ={' '}
                <strong className="text-[var(--ink)]">{canary.psi.toFixed(4)}</strong> (Threshold = 0.250)
              </div>
              <div>
                Canary Acc = 94.2% − min(28, 8.5·{canary.psi.toFixed(3)} + 26·{conceptShift.toFixed(2)}) ={' '}
                <strong className="text-[var(--ink)]">{canary.canaryAccPct.toFixed(1)}%</strong>
              </div>
              <div>
                KL(P_live ‖ P_train) = {canary.klBits.toFixed(4)} bits · p99 Latency ={' '}
                {canary.p99LatencyMs.toFixed(1)} ms
              </div>
            </>
          )}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs text-[var(--ink-2)] tabular-nums">
          {subTab === 'systems'
            ? `Hardware: ${hwReport.hardware.name} (${hwReport.hardware.bandwidthGBs} GB/s). Bottleneck: ${hwReport.bottleneck}. Latency: ${hwReport.estimatedLatencyMs.toFixed(1)}ms vs ${latencyBudgetMs}ms SLA.`
            : `Canary routing: ${
                canary.gateDecision === 'ROLLBACK'
                  ? '100% routed back to stable v1.4 due to SLA/PSI breach'
                  : `${canary.routedCanaryPct}% canary v1.5 / ${100 - canary.routedCanaryPct}% baseline v1.4`
              }.`}
        </div>
      }
      controls={
        subTab === 'systems' || subTab === 'deploy' ? (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
                Target Accelerator
              </label>
              <select
                value={hardwareId}
                onChange={(e) => setHardwareId(e.target.value as HardwareTargetId)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                {Object.values(HARDWARE_TARGETS).map((hw) => (
                  <option key={hw.id} value={hw.id}>
                    {hw.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
                Numerical Precision
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['fp32', 'fp16', 'int8', 'int4'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPrecision(p)}
                    className={`py-1.5 text-xs font-mono ${
                      precision === p ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <SliderRow
              label="Transformer Layers"
              value={layers}
              min={4}
              max={24}
              step={2}
              onChange={setLayers}
            />
            <SliderRow
              label="Hidden Width d"
              value={hiddenWidth}
              min={128}
              max={1024}
              step={64}
              onChange={setHiddenWidth}
            />
            <SliderRow
              label="Sequence Length"
              value={seqLength}
              min={32}
              max={512}
              step={32}
              onChange={setSeqLength}
            />
            <SliderRow
              label="Pruning Sparsity"
              value={pruningRatio}
              min={0}
              max={0.7}
              step={0.1}
              onChange={setPruningRatio}
            />
            <SliderRow
              label="LoRA Rank (0=Full)"
              value={loraRank}
              min={0}
              max={64}
              step={8}
              onChange={setLoraRank}
            />
            <SliderRow label="Batch Size" value={batchSize} min={1} max={32} step={1} onChange={setBatchSize} />
          </div>
        ) : (
          <div className="space-y-3.5">
            <SliderRow
              label="Covariate Drift Shift"
              value={driftShift}
              min={0}
              max={0.55}
              step={0.02}
              onChange={setDriftShift}
            />
            <SliderRow
              label="Concept Shift P(Y|X)"
              value={conceptShift}
              min={0}
              max={0.35}
              step={0.02}
              onChange={setConceptShift}
            />
            <SliderRow
              label="Request Load (RPS)"
              value={trafficRps}
              min={20}
              max={280}
              step={10}
              onChange={setTrafficRps}
            />
            <SliderRow
              label="Batch Queue Window"
              value={batchWindowMs}
              min={1}
              max={12}
              step={1}
              unit="ms"
              onChange={setBatchWindowMs}
            />
            <SliderRow
              label="Canary Traffic Share"
              value={canaryTraffic}
              min={5}
              max={50}
              step={5}
              unit="%"
              onChange={setCanaryTraffic}
            />
          </div>
        )
      }
    />
  );
};
