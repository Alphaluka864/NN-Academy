import React, { useState, useEffect } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import { PerformanceMetricsDashboard } from './PerformanceMetricsDashboard';
import { ACTIVATIONS } from '../../engine/activations';
import { LOSSES } from '../../engine/losses';
import { LossType, SimulationSnapshot } from '../../types/academy';
import {
  CheckCircle2,
  Play,
  RotateCcw,
} from 'lucide-react';

interface BackpropEngineLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (type: 'backprop-step-reduce' | 'exploration-complete') => void;
  showEmbeddedPerfMetrics?: boolean;
}

type GraphNodeId = 'x1' | 'x2' | 'w1' | 'w2' | 'b' | 'p1' | 'p2' | 'z' | 'a' | 'loss';

export const BackpropEngineLab: React.FC<BackpropEngineLabProps> = ({
  onSnapshotChange,
  onValidationPass,
  showEmbeddedPerfMetrics = true,
}) => {
  const [x1, setX1] = useState(0.8);
  const [x2, setX2] = useState(-0.6);
  const [w1, setW1] = useState(0.5); // starting at 0.5, can slide to 0.8!
  const [w2, setW2] = useState(1.2);
  const [bias, setBias] = useState(-0.4);
  const [targetY, setTargetY] = useState(1.0);
  const [learningRate, setLearningRate] = useState(0.15);
  const [lossType, setLossType] = useState<LossType>('bce');
  const [activation, setActivation] = useState<'sigmoid' | 'tanh' | 'relu'>('sigmoid');

  const [selectedNodeId, setSelectedNodeId] = useState<GraphNodeId>('a');
  const [prevLoss, setPrevLoss] = useState<number | null>(null);

  const actSpec = ACTIVATIONS[activation];
  const lossSpec = LOSSES[lossType];

  const p1 = w1 * x1;
  const p2 = w2 * x2;
  const z = p1 + p2 + bias;
  const a = actSpec.fn(z);
  const loss = lossSpec.compute(a, targetY);

  const dL_da = lossSpec.gradient(a, targetY);
  const da_dz = actSpec.derivative(z);
  const dz = dL_da * da_dz;

  const dW1 = dz * x1;
  const dW2 = dz * x2;
  const db = dz;

  const eps = 1e-4;
  const p1Plus = (w1 + eps) * x1;
  const zPlus = p1Plus + p2 + bias;
  const aPlus = actSpec.fn(zPlus);
  const lossPlus = lossSpec.compute(aPlus, targetY);

  const p1Minus = (w1 - eps) * x1;
  const zMinus = p1Minus + p2 + bias;
  const aMinus = actSpec.fn(zMinus);
  const lossMinus = lossSpec.compute(aMinus, targetY);

  const numericalW1 = (lossPlus - lossMinus) / (2 * eps);
  const gradError = Math.abs(dW1 - numericalW1);

  useEffect(() => {
    onSnapshotChange({
      labId: 'backprop',
      title: 'Backpropagation Engine & Computational Graph Lab',
      selectedComponent: `Node: ${selectedNodeId}`,
      summaryMetrics: {
        w1: w1.toFixed(2),
        Loss: loss.toFixed(4),
        Delta_δ: dz.toFixed(4),
        dW1: dW1.toFixed(4),
        GradError: gradError.toExponential(1),
      },
      architectureLayers: [
        {
          id: 'backprop-neuron-1',
          label: 'Neuron Layer 1',
          inFeatures: 2,
          outFeatures: 1,
          activation,
          connections: 2,
        },
      ],
      architectureTopology: '[2, 1]',
    });
  }, [w1, loss, dz, dW1, gradError, selectedNodeId, activation, onSnapshotChange]);

  const handleApplyGradientStep = () => {
    const beforeLoss = loss;
    const nextW1 = w1 - learningRate * dW1;
    const nextW2 = w2 - learningRate * dW2;
    const nextBias = bias - learningRate * db;

    setPrevLoss(beforeLoss);
    setW1(Number(nextW1.toFixed(4)));
    setW2(Number(nextW2.toFixed(4)));
    setBias(Number(nextBias.toFixed(4)));

    const newP1 = nextW1 * x1;
    const newZ = newP1 + nextW2 * x2 + nextBias;
    const newA = actSpec.fn(newZ);
    const newLoss = lossSpec.compute(newA, targetY);

    if (newLoss < beforeLoss) {
      onValidationPass?.('backprop-step-reduce');
    }
  };

  const handleResetWeights = () => {
    setW1(0.5);
    setW2(1.2);
    setBias(-0.4);
    setPrevLoss(null);
  };

  const nodeDetails: Record<
    GraphNodeId,
    { title: string; formula: string; forwardVal: number; localDeriv: string; chainRule: string }
  > = {
    x1: { title: 'Input Feature x₁', formula: 'Given input', forwardVal: x1, localDeriv: '—', chainRule: 'Leaf node' },
    x2: { title: 'Input Feature x₂', formula: 'Given input', forwardVal: x2, localDeriv: '—', chainRule: 'Leaf node' },
    w1: { title: 'Weight w₁', formula: 'Learned parameter', forwardVal: w1, localDeriv: '—', chainRule: `∂L/∂w₁ = δ · x₁ = ${dW1.toFixed(4)}` },
    w2: { title: 'Weight w₂', formula: 'Learned parameter', forwardVal: w2, localDeriv: '—', chainRule: `∂L/∂w₂ = δ · x₂ = ${dW2.toFixed(4)}` },
    b: { title: 'Bias b', formula: 'Learned parameter', forwardVal: bias, localDeriv: '—', chainRule: `∂L/∂b = δ = ${db.toFixed(4)}` },
    p1: { title: 'Product Node p₁', formula: 'p₁ = w₁ · x₁', forwardVal: p1, localDeriv: '∂p₁/∂w₁ = x₁, ∂p₁/∂x₁ = w₁', chainRule: `δ_p1 = δ · w₁ = ${(dz * w1).toFixed(4)}` },
    p2: { title: 'Product Node p₂', formula: 'p₂ = w₂ · x₂', forwardVal: p2, localDeriv: '∂p₂/∂w₂ = x₂, ∂p₂/∂x₂ = w₂', chainRule: `δ_p2 = δ · w₂ = ${(dz * w2).toFixed(4)}` },
    z: { title: 'Summation Node z', formula: 'z = p₁ + p₂ + b', forwardVal: z, localDeriv: '∂z/∂p₁ = 1, ∂z/∂b = 1', chainRule: `δ = ∂L/∂z = (∂L/∂a)(da/dz) = ${dz.toFixed(4)}` },
    a: { title: 'Activation Node a', formula: `a = ${actSpec.name}(z)`, forwardVal: a, localDeriv: `da/dz = f'(z) = ${da_dz.toFixed(4)}`, chainRule: `∂L/∂a = ${dL_da.toFixed(4)}` },
    loss: { title: 'Loss Objective L', formula: `L = ${lossType.toUpperCase()}(a, y)`, forwardVal: loss, localDeriv: `∂L/∂a = ${dL_da.toFixed(4)}`, chainRule: `Total Objective L = ${loss.toFixed(4)}` },
  };

  const activeNode = nodeDetails[selectedNodeId];

  return (
    <LabShell
      title="Backpropagation Engine & Computational Graph Laboratory"
      subtitle="Propagate δ Backward through computational graph nodes for Backpropagation Gradient Flow, local derivatives, chain-rule contributions, and finite-difference gradient checks."
      selectedComponent={activeNode.title}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[var(--ink-2)]">
            <span>
              Loss L = <strong className="text-[var(--ink)]">{loss.toFixed(4)}</strong>
            </span>
            <span>
              ŷ = <strong className="text-[var(--teal)]">{a.toFixed(4)}</strong> (Target y={targetY})
            </span>
            <span>
              δ = <strong className="text-[var(--amber)]">{dz.toFixed(4)}</strong>
            </span>
            <span>
              ∂L/∂w₁ = <strong className="text-[var(--emerald)]">{dW1.toFixed(4)}</strong>
            </span>
            {prevLoss !== null && (
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--emerald)]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {prevLoss.toFixed(4)} → {loss.toFixed(4)}
              </span>
            )}
          </div>
          <span className="font-mono tabular-nums text-[var(--muted)]">
            Finite-Diff Error (|ana − num|): <strong className="text-[var(--emerald)]">{gradError.toExponential(1)}</strong>
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <svg
            viewBox="0 0 520 260"
            className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] select-none"
          >
            <defs>
              <marker
                id="bp-fwd-eng"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--teal)" />
              </marker>
            </defs>

            {[
              { fromX: 55, fromY: 65, toX: 140, toY: 65 },
              { fromX: 55, fromY: 195, toX: 140, toY: 135 },
              { fromX: 55, fromY: 105, toX: 140, toY: 75, color: 'var(--amber)' },
              { fromX: 55, fromY: 155, toX: 140, toY: 125, color: 'var(--amber)' },
              { fromX: 200, fromY: 80, toX: 290, toY: 110 },
              { fromX: 200, fromY: 130, toX: 290, toY: 120 },
              { fromX: 140, fromY: 220, toX: 290, toY: 130, color: 'var(--amber)' },
              { fromX: 350, fromY: 120, toX: 410, toY: 120 },
              { fromX: 435, fromY: 120, toX: 475, toY: 120 },
            ].map((edge, i) => (
              <line
                key={i}
                x1={edge.fromX}
                y1={edge.fromY}
                x2={edge.toX}
                y2={edge.toY}
                stroke={edge.color ?? 'var(--teal)'}
                strokeWidth={2}
                strokeOpacity={0.65}
                markerEnd="url(#bp-fwd-eng)"
              />
            ))}

            {[
              { id: 'x1' as const, cx: 45, cy: 65, label: 'x₁', val: x1.toFixed(2) },
              { id: 'x2' as const, cx: 45, cy: 195, label: 'x₂', val: x2.toFixed(2) },
              { id: 'w1' as const, cx: 45, cy: 105, label: 'w₁', val: w1.toFixed(2), highlight: true },
              { id: 'w2' as const, cx: 45, cy: 155, label: 'w₂', val: w2.toFixed(2), highlight: true },
              { id: 'b' as const, cx: 130, cy: 220, label: 'b', val: bias.toFixed(2), highlight: true },
              { id: 'p1' as const, cx: 170, cy: 80, label: 'p₁=w₁x₁', val: p1.toFixed(2) },
              { id: 'p2' as const, cx: 170, cy: 130, label: 'p₂=w₂x₂', val: p2.toFixed(2) },
              { id: 'z' as const, cx: 320, cy: 120, label: 'Σ+b', val: z.toFixed(2) },
              { id: 'a' as const, cx: 422, cy: 120, label: 'σ(z)', val: a.toFixed(3) },
              { id: 'loss' as const, cx: 490, cy: 120, label: 'L', val: loss.toFixed(3), isLoss: true },
            ].map((node) => {
              const isSelected = selectedNodeId === node.id;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNodeId(node.id)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={node.cx}
                    cy={node.cy}
                    r={node.isLoss ? 20 : 23}
                    fill={node.isLoss ? 'var(--amber-soft)' : node.highlight ? 'var(--pop-bg)' : 'var(--sheet)'}
                    stroke={isSelected ? 'var(--ink)' : node.highlight ? 'var(--amber)' : 'var(--teal)'}
                    strokeWidth={isSelected ? 2.8 : 1.6}
                  />
                  <text
                    x={node.cx}
                    y={node.cy - 3}
                    textAnchor="middle"
                    style={{ fill: 'var(--muted)' }}
                    className="text-[9px] font-mono select-none"
                  >
                    {node.label}
                  </text>
                  <text
                    x={node.cx}
                    y={node.cy + 10}
                    textAnchor="middle"
                    style={{ fill: 'var(--ink)' }}
                    className="text-[10.5px] font-mono font-bold select-none tabular-nums"
                  >
                    {node.val}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="studio-card-inset p-4 space-y-2 font-mono text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-base text-[var(--ink)]">
                {activeNode.title}
              </span>
              <span className="text-[var(--teal)] font-semibold">
                Forward Value: {activeNode.forwardVal.toFixed(4)}
              </span>
            </div>
            <div className="text-[var(--ink-2)]">
              Operation Formula: <strong>{activeNode.formula}</strong>
            </div>
            <div className="text-[var(--muted)]">
              Local Derivative: {activeNode.localDeriv}
            </div>
            <div className="text-[var(--amber)] font-semibold pt-1 border-t border-[var(--line)]">
              Chain Rule &amp; Gradient Contribution: {activeNode.chainRule}
            </div>
          </div>

          {showEmbeddedPerfMetrics && (
            <PerformanceMetricsDashboard
              layers={[
                {
                  id: 'backprop-neuron-1',
                  label: 'Neuron Layer 1',
                  inFeatures: 2,
                  outFeatures: 1,
                  activation,
                },
              ]}
              topologyLabel="[2, 1]"
              defaultBatchSize={1}
            />
          )}
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2.5 text-[var(--ink)] tabular-nums">
          <div className="text-xs text-[var(--muted)] mb-1">Chain Rule Derivation Tree</div>
          <div>1. Forward: p₁ = w₁·x₁ = {w1.toFixed(2)} × {x1.toFixed(2)} = <strong>{p1.toFixed(3)}</strong></div>
          <div>2. Forward: z = p₁ + p₂ + b = {p1.toFixed(3)} + {p2.toFixed(3)} + ({bias.toFixed(2)}) = <strong>{z.toFixed(3)}</strong></div>
          <div>3. Forward: a = σ(z) = 1 / (1 + e^{`-${z.toFixed(3)}`}) = <strong className="text-[var(--teal)]">{a.toFixed(4)}</strong></div>
          <div>4. Loss: L = BCE(a, y) = −[y ln a + (1−y) ln(1−a)] = <strong className="text-[var(--amber)]">{loss.toFixed(4)}</strong></div>
          <div className="pt-2 border-t border-[var(--line)]">
            5. Backward Delta: δ = ∂L/∂z = (∂L/∂a)(da/dz) = ({dL_da.toFixed(3)})({da_dz.toFixed(3)}) = <strong className="text-[var(--amber)]">{dz.toFixed(4)}</strong>
          </div>
          <div>6. Parameter Gradient: ∂L/∂w₁ = δ · x₁ = ({dz.toFixed(3)})({x1.toFixed(3)}) = <strong className="text-[var(--emerald)]">{dW1.toFixed(4)}</strong></div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-bold">
            Backpropagation Gradient Flow and Central Finite-Difference Verification (ε = 1e-4)
          </div>
          <div>Analytical ∂L/∂w₁: <strong>{dW1.toFixed(7)}</strong></div>
          <div>Numerical (L(w₁+ε) − L(w₁−ε)) / 2ε: <strong>{numericalW1.toFixed(7)}</strong></div>
          <div className="text-[var(--emerald)]">
            Absolute Discrepancy: <strong>{gradError.toExponential(2)}</strong> (PASS ≤ 1e-4)
          </div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Edit Weights &amp; Input Controls
            </span>
            <button
              type="button"
              onClick={handleResetWeights}
              className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-xs"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          <SliderRow
            label="Weight w₁ (Try 0.5 → 0.8)"
            value={w1}
            min={-2.0}
            max={2.0}
            step={0.1}
            onChange={setW1}
          />
          <SliderRow label="Weight w₂" value={w2} min={-2.0} max={2.0} step={0.1} onChange={setW2} />
          <SliderRow label="Bias b" value={bias} min={-2.0} max={2.0} step={0.1} onChange={setBias} />
          <SliderRow label="Input x₁" value={x1} min={-1.5} max={1.5} step={0.1} onChange={setX1} />
          <SliderRow label="Input x₂" value={x2} min={-1.5} max={1.5} step={0.1} onChange={setX2} />

          <div className="flex items-center justify-between text-xs pt-1">
            <span className="font-medium text-[var(--ink-2)]">Target Label y</span>
            <div className="flex gap-1.5">
              {[0, 1].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTargetY(t)}
                  className={`px-3 py-1 font-mono text-xs ${
                    targetY === t ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  y={t}
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Learning Rate η"
            value={learningRate}
            min={0.01}
            max={0.5}
            step={0.02}
            onChange={setLearningRate}
          />

          <button
            type="button"
            onClick={handleApplyGradientStep}
            className="btn-pop w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs"
          >
            <Play className="w-3.5 h-3.5" />
            Apply Gradient Descent Step (w₁ ← w₁ − η·∂L/∂w₁)
          </button>
        </div>
      }
    />
  );
};
