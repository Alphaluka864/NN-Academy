import React, { useState, useEffect } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import { ACTIVATIONS } from '../../engine/activations';
import {
  computeNeuronHyperplane,
  sigmoidNeuronBinaryCrossEntropy,
} from '../../engine/mathLab';
import { ActivationType, SimulationSnapshot } from '../../types/academy';
import { CheckCircle2, Play, RotateCcw } from 'lucide-react';

interface NeuronLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

const AND_SAMPLES = [
  { x1: 0, x2: 0, y: 0 },
  { x1: 0, x2: 1, y: 0 },
  { x1: 1, x2: 0, y: 0 },
  { x1: 1, x2: 1, y: 1 },
];

export const ArtificialNeuronLab: React.FC<NeuronLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [x1, setX1] = useState(1.0);
  const [x2, setX2] = useState(1.0);
  const [w1, setW1] = useState(1.8);
  const [w2, setW2] = useState(1.5);
  const [bias, setBias] = useState(-1.2);
  const [activation, setActivation] = useState<ActivationType>('sigmoid');
  const [selectedPart, setSelectedPart] = useState<'inputs' | 'sum' | 'bias' | 'activation'>('sum');
  const [andVerified, setAndVerified] = useState(false);

  const actSpec = ACTIVATIONS[activation];
  const p1 = w1 * x1;
  const p2 = w2 * x2;
  const z = p1 + p2 + bias;
  const a = actSpec.fn(z);
  const deriv = actSpec.derivative(z);

  const bceEval = sigmoidNeuronBinaryCrossEntropy(w1, w2, bias, AND_SAMPLES, 1.2);

  // Check AND gate truth table on current parameters
  const evalPair = (ix1: number, ix2: number) => actSpec.fn(w1 * ix1 + w2 * ix2 + bias);
  const o00 = evalPair(0, 0);
  const o01 = evalPair(0, 1);
  const o10 = evalPair(1, 0);
  const o11 = evalPair(1, 1);
  const isAndGateValid = o11 > 0.8 && o00 < 0.2 && o01 < 0.2 && o10 < 0.2;

  useEffect(() => {
    if (isAndGateValid && !andVerified) {
      setAndVerified(true);
      onValidationPass?.();
    }
  }, [isAndGateValid, andVerified, onValidationPass]);

  useEffect(() => {
    onSnapshotChange({
      labId: 'neuron',
      title: 'Artificial Neuron Computational Pipeline',
      selectedComponent: selectedPart,
      summaryMetrics: {
        Inputs: `[${x1.toFixed(1)}, ${x2.toFixed(1)}]`,
        Weights: `[${w1.toFixed(2)}, ${w2.toFixed(2)}]`,
        Bias: bias.toFixed(2),
        PreActivation_z: z.toFixed(4),
        Output_a: a.toFixed(4),
        Activation: actSpec.name,
      },
      architectureLayers: [
        {
          id: 'neuron-l1',
          label: 'Single Neuron',
          inFeatures: 2,
          outFeatures: 1,
          activation,
          connections: 2,
        },
      ],
      architectureTopology: '[2, 1]',
    });
  }, [x1, x2, w1, w2, bias, z, a, activation, actSpec.name, selectedPart, onSnapshotChange]);

  const handleTrainStep = () => {
    setActivation('sigmoid');
    setW1(Number(Math.max(-6, Math.min(6, bceEval.nextW1)).toFixed(2)));
    setW2(Number(Math.max(-6, Math.min(6, bceEval.nextW2)).toFixed(2)));
    setBias(Number(Math.max(-8, Math.min(6, bceEval.nextBias)).toFixed(2)));
  };

  // 2D decision boundary line: w1*x + w2*y + bias = 0
  const mapX = (v: number) => 24 + ((v + 0.5) / 2) * 152;
  const mapY = (v: number) => 176 - ((v + 0.5) / 2) * 152;
  const rawLine = computeNeuronHyperplane(w1, w2, bias, [-0.5, 1.5]);
  const linePts = rawLine
    ? {
        x1: mapX(rawLine.x1),
        y1: mapY(rawLine.y1),
        x2: mapX(rawLine.x2),
        y2: mapY(rawLine.y2),
      }
    : null;

  // Weight normal vector indicator anchored at center of [0,1]^2
  const wNorm = Math.hypot(w1, w2) || 1;
  const nx = (w1 / wNorm) * 0.35;
  const ny = (w2 / wNorm) * 0.35;

  return (
    <LabShell
      title="Level 2 · Artificial Neuron Pipeline"
      subtitle="INPUTS → WEIGHTED SUM → BIAS → ACTIVATION → OUTPUT"
      selectedComponent={selectedPart}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            Challenge: Tune weights &amp; bias so (1,1) &gt; 0.8 and (0,0), (1,0), (0,1) &lt; 0.2 (Logical AND).
          </span>
          {isAndGateValid ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--emerald)]">
              <CheckCircle2 className="w-4 h-4" />
              AND Gate Validated
            </span>
          ) : (
            <span className="font-mono tabular-nums text-[var(--muted)]">
              (1,1)={o11.toFixed(2)} · (1,0)={o10.toFixed(2)} · (0,1)={o01.toFixed(2)} · BCE={bceEval.loss.toFixed(3)}
            </span>
          )}
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <svg
              viewBox="0 0 470 206"
              className="lg:col-span-8 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
            >
              {/* Connections */}
              <line
                x1={70}
                y1={56}
                x2={205}
                y2={104}
                stroke={w1 >= 0 ? 'var(--teal)' : 'var(--amber)'}
                strokeWidth={Math.max(1.4, Math.min(5.5, Math.abs(w1)))}
                strokeLinecap="round"
              />
              <line
                x1={70}
                y1={148}
                x2={205}
                y2={104}
                stroke={w2 >= 0 ? 'var(--teal)' : 'var(--amber)'}
                strokeWidth={Math.max(1.4, Math.min(5.5, Math.abs(w2)))}
                strokeLinecap="round"
              />
              <line x1={235} y1={104} x2={315} y2={104} stroke="var(--muted)" strokeWidth={2} />
              <line x1={367} y1={104} x2={415} y2={104} stroke="var(--emerald)" strokeWidth={2.5} />

              {/* Input nodes */}
              <g onClick={() => setSelectedPart('inputs')} className="cursor-pointer">
                <circle
                  cx={50}
                  cy={56}
                  r={22}
                  fill="var(--sheet)"
                  stroke={selectedPart === 'inputs' ? 'var(--ink)' : 'var(--line-strong)'}
                  strokeWidth={selectedPart === 'inputs' ? 2.5 : 1.5}
                />
                <text x={50} y={53} textAnchor="middle" style={{ fill: 'var(--muted)' }} className="text-[10px] font-mono">
                  x₁
                </text>
                <text x={50} y={66} textAnchor="middle" style={{ fill: 'var(--ink)' }} className="text-[12px] font-mono font-bold">
                  {x1.toFixed(1)}
                </text>

                <circle
                  cx={50}
                  cy={148}
                  r={22}
                  fill="var(--sheet)"
                  stroke={selectedPart === 'inputs' ? 'var(--ink)' : 'var(--line-strong)'}
                  strokeWidth={selectedPart === 'inputs' ? 2.5 : 1.5}
                />
                <text x={50} y={145} textAnchor="middle" style={{ fill: 'var(--muted)' }} className="text-[10px] font-mono">
                  x₂
                </text>
                <text x={50} y={158} textAnchor="middle" style={{ fill: 'var(--ink)' }} className="text-[12px] font-mono font-bold">
                  {x2.toFixed(1)}
                </text>
              </g>

              {/* Weight labels */}
              <text
                x={132}
                y={64}
                textAnchor="middle"
                style={{ fill: w1 >= 0 ? 'var(--teal)' : 'var(--amber)' }}
                className="text-[11px] font-mono font-bold"
              >
                w₁={w1.toFixed(2)}
              </text>
              <text
                x={132}
                y={144}
                textAnchor="middle"
                style={{ fill: w2 >= 0 ? 'var(--teal)' : 'var(--amber)' }}
                className="text-[11px] font-mono font-bold"
              >
                w₂={w2.toFixed(2)}
              </text>

              {/* Summation + Bias */}
              <g onClick={() => setSelectedPart('sum')} className="cursor-pointer">
                <circle
                  cx={220}
                  cy={104}
                  r={28}
                  fill="var(--pop-bg)"
                  stroke="var(--ink)"
                  strokeWidth={selectedPart === 'sum' ? 2.6 : 1.5}
                />
                <text x={220} y={100} textAnchor="middle" style={{ fill: 'var(--ink-2)' }} className="text-[10px] font-mono">
                  Σ + b
                </text>
                <text x={220} y={114} textAnchor="middle" style={{ fill: 'var(--ink)' }} className="text-[11px] font-mono font-bold">
                  z={z.toFixed(2)}
                </text>
              </g>

              {/* Bias stem */}
              <g onClick={() => setSelectedPart('bias')} className="cursor-pointer">
                <line x1={220} y1={36} x2={220} y2={76} stroke="var(--amber)" strokeWidth={1.8} strokeDasharray="3 2" />
                <rect
                  x={186}
                  y={12}
                  width={68}
                  height={24}
                  rx={6}
                  fill="var(--amber-soft)"
                  stroke={selectedPart === 'bias' ? 'var(--ink)' : 'var(--amber)'}
                  strokeWidth={selectedPart === 'bias' ? 2 : 1.3}
                />
                <text x={220} y={28} textAnchor="middle" style={{ fill: 'var(--ink)' }} className="text-[10px] font-mono font-bold">
                  b={bias.toFixed(2)}
                </text>
              </g>

              {/* Activation */}
              <g onClick={() => setSelectedPart('activation')} className="cursor-pointer">
                <rect
                  x={315}
                  y={76}
                  width={54}
                  height={56}
                  rx={8}
                  fill="var(--sheet)"
                  stroke={selectedPart === 'activation' ? 'var(--ink)' : 'var(--emerald)'}
                  strokeWidth={selectedPart === 'activation' ? 2.6 : 1.6}
                />
                <text x={342} y={100} textAnchor="middle" style={{ fill: 'var(--emerald)' }} className="text-[10px] font-mono font-bold">
                  f(z)
                </text>
                <text x={342} y={116} textAnchor="middle" style={{ fill: 'var(--ink)' }} className="text-[10px] font-mono">
                  {activation}
                </text>
              </g>

              {/* Final output */}
              <circle cx={435} cy={104} r={22} fill="var(--emerald)" stroke="var(--ink)" strokeWidth={1.4} />
              <text x={435} y={99} textAnchor="middle" fill="#ffffff" fillOpacity={0.85} className="text-[9px] font-mono">
                a
              </text>
              <text x={435} y={113} textAnchor="middle" fill="#ffffff" className="text-[12px] font-mono font-bold">
                {a.toFixed(2)}
              </text>
            </svg>

            {/* 2D Decision Plane */}
            <svg
              viewBox="0 0 200 200"
              className="lg:col-span-4 w-full max-w-[220px] mx-auto rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
            >
              {/* Grid lines for 0 and 1 */}
              <line x1={mapX(0)} y1={24} x2={mapX(0)} y2={176} stroke="var(--line-strong)" strokeWidth={0.8} />
              <line x1={mapX(1)} y1={24} x2={mapX(1)} y2={176} stroke="var(--line-strong)" strokeDasharray="2 2" strokeWidth={0.8} />
              <line x1={24} y1={mapY(0)} x2={176} y2={mapY(0)} stroke="var(--line-strong)" strokeWidth={0.8} />
              <line x1={24} y1={mapY(1)} x2={176} y2={mapY(1)} stroke="var(--line-strong)" strokeDasharray="2 2" strokeWidth={0.8} />

              {linePts && (
                <line
                  x1={linePts.x1}
                  y1={linePts.y1}
                  x2={linePts.x2}
                  y2={linePts.y2}
                  stroke="var(--ink)"
                  strokeWidth={2.2}
                />
              )}

              {/* Weight orientation arrow */}
              <line
                x1={mapX(0.5)}
                y1={mapY(0.5)}
                x2={mapX(0.5 + nx)}
                y2={mapY(0.5 + ny)}
                stroke="var(--teal)"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <circle cx={mapX(0.5 + nx)} cy={mapY(0.5 + ny)} r={2.8} fill="var(--teal)" />

              {[
                { px: 0, py: 0, out: o00 },
                { px: 0, py: 1, out: o01 },
                { px: 1, py: 0, out: o10 },
                { px: 1, py: 1, out: o11 },
              ].map((pt, i) => (
                <g key={i}>
                  <circle
                    cx={mapX(pt.px)}
                    cy={mapY(pt.py)}
                    r={7}
                    fill={pt.out >= 0.5 ? 'var(--emerald)' : '#dc2626'}
                    stroke="var(--ink)"
                    strokeWidth={1.2}
                  />
                  <text
                    x={mapX(pt.px)}
                    y={mapY(pt.py) - 10}
                    textAnchor="middle"
                    style={{ fill: 'var(--ink-2)' }}
                    className="text-[8.5px] font-mono font-semibold"
                  >
                    ({pt.px},{pt.py}):{pt.out.toFixed(2)}
                  </text>
                </g>
              ))}
              {/* Current probe */}
              <circle cx={mapX(x1)} cy={mapY(x2)} r={5} fill="none" stroke="var(--amber)" strokeWidth={2.2} />
            </svg>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2 text-[var(--ink)]">
          <div>z = (w₁ · x₁) + (w₂ · x₂) + b</div>
          <div>
            z = ({w1.toFixed(2)} × {x1.toFixed(2)}) + ({w2.toFixed(2)} × {x2.toFixed(2)}) + ({bias.toFixed(2)})
          </div>
          <div>
            z = ({p1.toFixed(3)}) + ({p2.toFixed(3)}) + ({bias.toFixed(2)}) = <strong>{z.toFixed(4)}</strong>
          </div>
          <div>
            a = {actSpec.formula} = <strong>{a.toFixed(4)}</strong>
          </div>
          <div>
            Local slope {actSpec.derivativeFormula} = <strong>{deriv.toFixed(4)}</strong>
          </div>
          <div className="pt-2 border-t border-[var(--line)] text-xs text-[var(--muted)]">
            AND-Gate BCE Loss = {bceEval.loss.toFixed(4)} · ∂L/∂w₁ = {bceEval.dw1.toFixed(3)} · ∂L/∂w₂ ={' '}
            {bceEval.dw2.toFixed(3)} · ∂L/∂b = {bceEval.db.toFixed(3)}
          </div>
        </div>
      }
      computationalView={
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center font-mono text-xs">
          {[
            { step: '1. Inputs', val: `[${x1.toFixed(1)}, ${x2.toFixed(1)}]` },
            { step: '2. Products', val: `[${p1.toFixed(2)}, ${p2.toFixed(2)}]` },
            { step: '3. + Bias', val: `z = ${z.toFixed(3)}` },
            { step: '4. Activate', val: `${activation}(z)` },
            { step: '5. Output', val: `a = ${a.toFixed(4)}` },
          ].map((box) => (
            <div key={box.step} className="studio-card-inset p-3">
              <div className="text-[11px] text-[var(--muted)]">{box.step}</div>
              <div className="font-bold text-[var(--ink)] mt-1 tabular-nums">{box.val}</div>
            </div>
          ))}
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Neuron Parameters
            </span>
            <button
              type="button"
              onClick={() => {
                setX1(1);
                setX2(1);
                setW1(1.8);
                setW2(1.5);
                setBias(-1.2);
                setActivation('sigmoid');
              }}
              className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-xs"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setW1(4.0);
                setW2(4.0);
                setBias(-6.0);
                setActivation('sigmoid');
              }}
              className="btn-studio py-1 text-[11px] font-semibold"
            >
              AND Gate
            </button>
            <button
              type="button"
              onClick={() => {
                setW1(4.0);
                setW2(4.0);
                setBias(-2.0);
                setActivation('sigmoid');
              }}
              className="btn-studio py-1 text-[11px] font-semibold"
            >
              OR Gate
            </button>
            <button
              type="button"
              onClick={() => {
                setW1(-4.0);
                setW2(-4.0);
                setBias(6.0);
                setActivation('sigmoid');
              }}
              className="btn-studio py-1 text-[11px] font-semibold"
            >
              NAND
            </button>
          </div>

          <SliderRow label="Input x₁" value={x1} min={0} max={1} step={0.1} onChange={setX1} />
          <SliderRow label="Input x₂" value={x2} min={0} max={1} step={0.1} onChange={setX2} />
          <SliderRow label="Weight w₁" value={w1} min={-6} max={6} step={0.1} onChange={setW1} />
          <SliderRow label="Weight w₂" value={w2} min={-6} max={6} step={0.1} onChange={setW2} />
          <SliderRow label="Bias b" value={bias} min={-8} max={6} step={0.1} onChange={setBias} />

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Activation Function
            </label>
            <select
              value={activation}
              onChange={(e) => setActivation(e.target.value as ActivationType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.values(ACTIVATIONS).map((act) => (
                <option key={act.id} value={act.id}>
                  {act.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleTrainStep}
            className="btn-pop w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs"
          >
            <Play className="w-3.5 h-3.5" />
            1-Step Gradient Train (AND BCE: {bceEval.loss.toFixed(3)})
          </button>
        </div>
      }
    />
  );
};

interface ActivationLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

export const ActivationFunctionsLab: React.FC<ActivationLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [primary, setPrimary] = useState<ActivationType>('sigmoid');
  const [compare, setCompare] = useState<ActivationType>('relu');
  const [zVal, setZVal] = useState(1.2);
  const [depthLayers, setDepthLayers] = useState(8);

  const specA = ACTIVATIONS[primary];
  const specB = ACTIVATIONS[compare];

  const valA = specA.fn(zVal);
  const derivA = specA.derivative(zVal);
  const valB = specB.fn(zVal);
  const derivB = specB.derivative(zVal);

  const survivalA = Math.pow(Math.abs(derivA), depthLayers);
  const survivalB = Math.pow(Math.abs(derivB), depthLayers);

  useEffect(() => {
    const stackLayers = Array.from({ length: Math.max(1, depthLayers) }, (_, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === depthLayers - 1;
      const inF = isFirst ? 2 : 4;
      const outF = isLast ? 1 : 4;
      return {
        id: `act-l${idx + 1}`,
        label: isLast ? `Output L${idx + 1}` : `Hidden L${idx + 1}`,
        inFeatures: inF,
        outFeatures: outF,
        activation: isLast ? ('sigmoid' as ActivationType) : primary,
        connections: inF * outF,
      };
    });
    const topo =
      depthLayers > 2 ? `[2, 4×${depthLayers - 1}, 1]` : `[2, ${depthLayers === 2 ? '4, ' : ''}1]`;
    onSnapshotChange({
      labId: 'activations',
      title: 'Activation Functions & Gradient Survival Lab',
      selectedComponent: `${specA.name} vs ${specB.name}`,
      summaryMetrics: {
        z: zVal.toFixed(2),
        [specA.name]: `f=${valA.toFixed(3)}, f'=${derivA.toFixed(3)}`,
        [specB.name]: `f=${valB.toFixed(3)}, f'=${derivB.toFixed(3)}`,
        [`${depthLayers}L_Survival`]: `${(survivalA * 100).toFixed(3)}% vs ${(survivalB * 100).toFixed(3)}%`,
      },
      architectureLayers: stackLayers,
      architectureTopology: topo,
    });
  }, [primary, specA, specB, zVal, valA, derivA, valB, derivB, depthLayers, survivalA, survivalB, onSnapshotChange]);

  const handleSelectPrimary = (next: ActivationType) => {
    setPrimary(next);
    onValidationPass?.();
  };

  const mapX = (z: number) => 20 + ((z + 5) / 10) * 320;
  const mapY = (y: number) => 130 - Math.max(-2, Math.min(4, y)) * 28;

  const buildPath = (fn: (z: number) => number) => {
    const pts: string[] = [];
    for (let z = -5; z <= 5; z += 0.15) {
      pts.push(`${z === -5 ? 'M' : 'L'} ${mapX(z).toFixed(1)} ${mapY(fn(z)).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <LabShell
      title="Level 4 · Activation & Derivative Laboratory"
      subtitle="Compare f(z), exact slope f'(z), saturation regions, and multi-layer gradient survival"
      selectedComponent={specA.name}
      visualView={
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--muted)] mb-1.5">
                Activation Output f(z) · Solid: {specA.name} · Dashed: {specB.name}
              </div>
              <svg
                viewBox="0 0 360 200"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                <line x1={20} y1={130} x2={340} y2={130} stroke="var(--muted)" strokeWidth={0.9} />
                <line x1={180} y1={10} x2={180} y2={190} stroke="var(--muted)" strokeWidth={0.9} />
                <path d={buildPath(specB.fn)} fill="none" stroke="var(--emerald)" strokeWidth={2.2} strokeDasharray="5 3" />
                <path d={buildPath(specA.fn)} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
                <line x1={mapX(zVal)} y1={10} x2={mapX(zVal)} y2={190} stroke="var(--amber)" strokeWidth={1.3} strokeDasharray="2 2" />
                <circle cx={mapX(zVal)} cy={mapY(valA)} r={4.5} fill="var(--accent)" />
                <circle cx={mapX(zVal)} cy={mapY(valB)} r={4.5} fill="var(--emerald)" />
              </svg>
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--muted)] mb-1.5">
                Derivative f&apos;(z) · Gradient Valve Through Backprop
              </div>
              <svg
                viewBox="0 0 360 200"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                <line x1={20} y1={130} x2={340} y2={130} stroke="var(--muted)" strokeWidth={0.9} />
                <line x1={180} y1={10} x2={180} y2={190} stroke="var(--muted)" strokeWidth={0.9} />
                <path d={buildPath(specB.derivative)} fill="none" stroke="var(--emerald)" strokeWidth={2.2} strokeDasharray="5 3" />
                <path d={buildPath(specA.derivative)} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
                <line x1={mapX(zVal)} y1={10} x2={mapX(zVal)} y2={190} stroke="var(--amber)" strokeWidth={1.3} strokeDasharray="2 2" />
                <circle cx={mapX(zVal)} cy={mapY(derivA)} r={4.5} fill="var(--accent)" />
                <circle cx={mapX(zVal)} cy={mapY(derivB)} r={4.5} fill="var(--emerald)" />
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="studio-card-inset p-3.5">
              <div className="font-display font-bold text-[var(--accent)]">
                {specA.name} · {depthLayers}-Layer Survival
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[var(--ink)] mt-1">
                {(survivalA * 100).toFixed(4)}%
              </div>
              <p className="text-[var(--muted)] mt-1">{specA.failureRisk}</p>
            </div>
            <div className="studio-card-inset p-3.5">
              <div className="font-display font-bold text-[var(--emerald)]">
                {specB.name} · {depthLayers}-Layer Survival
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[var(--ink)] mt-1">
                {(survivalB * 100).toFixed(4)}%
              </div>
              <p className="text-[var(--muted)] mt-1">{specB.failureRisk}</p>
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2 text-[var(--ink)]">
          <div>
            Primary: {specA.formula} · Derivative: {specA.derivativeFormula}
          </div>
          <div>
            At z = {zVal.toFixed(2)}: f(z) = {valA.toFixed(4)}, f&apos;(z) = {derivA.toFixed(4)}
          </div>
          <div className="pt-2 border-t border-[var(--line)]">
            Compare: {specB.formula} · Derivative: {specB.derivativeFormula}
          </div>
          <div>
            At z = {zVal.toFixed(2)}: f(z) = {valB.toFixed(4)}, f&apos;(z) = {derivB.toFixed(4)}
          </div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink)]">
          <div>
            Cumulative Chain Factor across {depthLayers} identical layers at z = {zVal.toFixed(2)}:
          </div>
          <div>
            {specA.name}: |{derivA.toFixed(4)}|^{depthLayers} = {survivalA.toExponential(3)}
          </div>
          <div>
            {specB.name}: |{derivB.toFixed(4)}|^{depthLayers} = {survivalB.toExponential(3)}
          </div>
        </div>
      }
      controls={
        <div className="space-y-4">
          <SliderRow label="Input Pre-Activation z" value={zVal} min={-4.5} max={4.5} step={0.1} onChange={setZVal} />
          <SliderRow label="Network Depth (Layers)" value={depthLayers} min={1} max={16} step={1} onChange={setDepthLayers} />
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">Primary Activation</label>
            <select
              value={primary}
              onChange={(e) => handleSelectPrimary(e.target.value as ActivationType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.values(ACTIVATIONS).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">Comparison Activation</label>
            <select
              value={compare}
              onChange={(e) => setCompare(e.target.value as ActivationType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.values(ACTIVATIONS).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      }
    />
  );
};
