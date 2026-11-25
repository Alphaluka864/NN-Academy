import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import { LOSSES } from '../../engine/losses';
import {
  LANDSCAPES,
  LandscapeId,
  simulateOptimizerTrajectory,
  summarizeTrajectory,
} from '../../engine/mathLab';
import {
  createMLP,
  cloneMLP,
  createOptimizerMemory,
  applyBatchTrainingStep,
  backpropSample,
  computeGradientFlowStats,
  evaluateDataset,
  generateDataset,
  MLPLayer,
} from '../../engine/mlp';
import { ActivationType, LossType, OptimizerType, SimulationSnapshot } from '../../types/academy';
import {
  FAILURE_SCENARIOS,
  FailureInvestigationReport,
  FailureScenarioId,
  runFailureInvestigation,
} from '../../engine/failureDiagnostics';
import { FailureInvestigationPanel } from './FailureInvestigationPanel';
import {
  Play,
  Pause,
  RotateCcw,
  StepForward,
  AlertTriangle,
  CheckCircle2,
  Wrench,
} from 'lucide-react';

interface LossLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

export const LossFunctionLab: React.FC<LossLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [lossType, setLossType] = useState<LossType>('bce');
  const [yTrue, setYTrue] = useState(1.0);
  const [yHat, setYHat] = useState(0.2);
  const [huberDelta, setHuberDelta] = useState(0.5);

  const spec = LOSSES[lossType];
  const currentLoss = spec.compute(yHat, yTrue, huberDelta);
  const currentGrad = spec.gradient(yHat, yTrue, huberDelta);

  const eps = 1e-4;
  const numGrad =
    (spec.compute(Math.min(0.99, yHat + eps), yTrue, huberDelta) -
      spec.compute(Math.max(0.01, yHat - eps), yTrue, huberDelta)) /
    (2 * eps);

  useEffect(() => {
    onSnapshotChange({
      labId: 'loss-lab',
      title: 'Loss Functions & Surfaces Lab',
      selectedComponent: spec.name,
      summaryMetrics: {
        Prediction: yHat.toFixed(2),
        Target: yTrue.toFixed(1),
        Loss: currentLoss.toFixed(4),
        Gradient: currentGrad.toFixed(4),
      },
    });
  }, [spec.name, yHat, yTrue, currentLoss, currentGrad, onSnapshotChange]);

  const selectLoss = (next: LossType) => {
    setLossType(next);
    onValidationPass?.();
  };

  const mapX = (x: number) => 28 + x * 292;
  const mapY = (y: number) => 172 - Math.min(4.5, y) * 33;

  const buildCurve = (lt: LossType) => {
    const pts: string[] = [];
    for (let p = 0.02; p <= 0.98; p += 0.02) {
      pts.push(
        `${p === 0.02 ? 'M' : 'L'} ${mapX(p).toFixed(1)} ${mapY(
          LOSSES[lt].compute(p, yTrue, huberDelta)
        ).toFixed(1)}`
      );
    }
    return pts.join(' ');
  };

  // Tangent line at current yHat
  const tDx = 0.14;
  const x1T = Math.max(0.02, yHat - tDx);
  const x2T = Math.min(0.98, yHat + tDx);
  const y1T = currentLoss + currentGrad * (x1T - yHat);
  const y2T = currentLoss + currentGrad * (x2T - yHat);

  return (
    <LabShell
      title="Level 6 · Loss Function Laboratory"
      subtitle="Compare error penalties, tangent slope ∂L/∂ŷ, and gradient steepness across MSE, MAE, BCE, and Huber"
      selectedComponent={spec.name}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            Active objective: <strong className="text-[var(--ink)]">{spec.name}</strong> ({spec.formula})
          </span>
          <span className="font-mono tabular-nums text-[var(--teal)] font-semibold">
            L={currentLoss.toFixed(4)} · ∂L/∂ŷ={currentGrad.toFixed(3)}
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <svg
            viewBox="0 0 340 198"
            className="w-full max-w-[460px] mx-auto rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
          >
            {/* Grid ticks */}
            {[0, 0.5, 1].map((tick) => (
              <g key={tick}>
                <line
                  x1={mapX(tick)}
                  y1={16}
                  x2={mapX(tick)}
                  y2={172}
                  stroke="var(--line)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <text
                  x={mapX(tick)}
                  y={186}
                  textAnchor="middle"
                  style={{ fill: 'var(--muted)' }}
                  className="text-[9.5px] font-mono tabular-nums"
                >
                  ŷ={tick.toFixed(1)}
                </text>
              </g>
            ))}

            {/* Axes */}
            <line x1={28} y1={172} x2={326} y2={172} stroke="var(--muted)" strokeWidth={1.2} />
            <line x1={28} y1={16} x2={28} y2={172} stroke="var(--muted)" strokeWidth={1.2} />

            {/* Reference curves */}
            <path
              d={buildCurve('mse')}
              fill="none"
              stroke="var(--muted-2)"
              strokeWidth={1.4}
              strokeDasharray="4 3"
            />
            <path
              d={buildCurve('bce')}
              fill="none"
              stroke="var(--emerald)"
              strokeWidth={1.4}
              strokeDasharray="2 2"
            />

            {/* Active curve */}
            <path d={buildCurve(lossType)} fill="none" stroke="var(--teal)" strokeWidth={2.8} />

            {/* Tangent slope line */}
            <line
              x1={mapX(x1T)}
              y1={Math.max(12, Math.min(182, mapY(y1T)))}
              x2={mapX(x2T)}
              y2={Math.max(12, Math.min(182, mapY(y2T)))}
              stroke="var(--amber)"
              strokeWidth={2}
              strokeLinecap="round"
            />

            {/* Probe point */}
            <circle
              cx={mapX(yHat)}
              cy={mapY(currentLoss)}
              r={5.2}
              fill="var(--amber)"
              stroke="var(--sheet)"
              strokeWidth={1.6}
            />
            <text
              x={Math.min(238, mapX(yHat) + 8)}
              y={Math.max(24, mapY(currentLoss) - 7)}
              style={{ fill: 'var(--amber)' }}
              className="text-[10px] font-mono font-bold tabular-nums"
            >
              L={currentLoss.toFixed(3)} (g={currentGrad.toFixed(2)})
            </text>

            {/* Legend */}
            <text x={242} y={25} style={{ fill: 'var(--teal)' }} className="text-[9.5px] font-mono font-bold">
              ── {lossType.toUpperCase()}
            </text>
            <text x={242} y={37} style={{ fill: 'var(--muted)' }} className="text-[9px] font-mono">
              -- MSE · ··· BCE
            </text>
          </svg>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="studio-card-inset p-3.5">
              <div className="font-display font-bold text-[var(--emerald)]">Best Suited For</div>
              <p className="text-[var(--ink-2)] mt-1 leading-relaxed">{spec.bestFor}</p>
            </div>
            <div className="studio-card-inset p-3.5">
              <div className="font-display font-bold text-[var(--amber)]">Watch Out For</div>
              <p className="text-[var(--ink-2)] mt-1 leading-relaxed">{spec.unsuitableFor}</p>
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2 text-[var(--ink-2)] tabular-nums">
          <div>
            Formula: <strong className="text-[var(--ink)]">{spec.formula}</strong>
          </div>
          <div>
            Analytical Derivative: <strong className="text-[var(--teal)]">{spec.derivativeFormula}</strong>
          </div>
          <div>
            Probe: ŷ = {yHat.toFixed(2)}, y = {yTrue.toFixed(1)}
            {lossType === 'huber' ? `, δ = ${huberDelta.toFixed(2)}` : ''}
          </div>
          <div className="text-[var(--ink)]">
            Loss = <strong>{currentLoss.toFixed(5)}</strong> · Analytical ∂L/∂ŷ ={' '}
            <strong className="text-[var(--amber)]">{currentGrad.toFixed(5)}</strong> · Finite Diff ={' '}
            <strong>{numGrad.toFixed(5)}</strong>
          </div>
        </div>
      }
      computationalView={
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center font-mono text-xs tabular-nums">
          {(['mse', 'mae', 'bce', 'huber'] as LossType[]).map((lt) => {
            const isActive = lt === lossType;
            return (
              <button
                key={lt}
                type="button"
                onClick={() => selectLoss(lt)}
                className={`p-3 rounded-xl border text-center transition-colors ${
                  isActive
                    ? 'bg-[var(--teal-soft)] border-[var(--teal)] text-[var(--ink)]'
                    : 'studio-card-inset hover:border-[var(--line-strong)] text-[var(--ink-2)]'
                }`}
              >
                <div className="uppercase text-[11px] text-[var(--muted)] font-bold">{lt}</div>
                <div className="text-sm font-bold text-[var(--ink)] mt-1">
                  {LOSSES[lt].compute(yHat, yTrue, huberDelta).toFixed(3)}
                </div>
                <div className="text-[11px] text-[var(--amber)] mt-0.5">
                  g={LOSSES[lt].gradient(yHat, yTrue, huberDelta).toFixed(2)}
                </div>
              </button>
            );
          })}
        </div>
      }
      controls={
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Active Loss Function
            </label>
            <select
              value={lossType}
              onChange={(e) => selectLoss(e.target.value as LossType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.values(LOSSES).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <SliderRow label="Prediction ŷ" value={yHat} min={0.02} max={0.98} step={0.02} onChange={setYHat} />

          {lossType === 'huber' && (
            <SliderRow
              label="Huber Threshold δ"
              value={huberDelta}
              min={0.1}
              max={1.0}
              step={0.05}
              onChange={setHuberDelta}
            />
          )}

          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--ink-2)]">Ground Truth y</span>
            <div className="flex gap-1.5">
              {[0, 1].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setYTrue(t)}
                  className={`px-3 py-1 font-mono text-xs ${
                    yTrue === t ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  y={t}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setYTrue(1);
              setYHat(0.04);
              onValidationPass?.();
            }}
            className="btn-studio w-full py-2 px-3 text-xs font-semibold"
          >
            Probe Confident Mistake (ŷ = 0.04, y = 1)
          </button>
        </div>
      }
    />
  );
};

interface OptimizerLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

const OPTIMIZER_EQUATIONS: Record<OptimizerType, string> = {
  sgd: 'θ ← θ − η·∇L',
  momentum: 'v ← βv + ∇L; θ ← θ − ηv',
  nesterov: 'v ← βv + ∇L(θ − ηβv); θ ← θ − ηv',
  adagrad: 's ← s + (∇L)²; θ ← θ − η∇L / √(s + ε)',
  rmsprop: 's ← 0.9s + 0.1(∇L)²; θ ← θ − η∇L / √(s + ε)',
  adam: 'm̂, v̂ bias-corrected 1st/2nd moments; θ ← θ − ηm̂ / (√v̂ + ε)',
  adamw: 'Adam + decoupled decay: θ ← θ(1 − λη) − ηm̂ / (√v̂ + ε)',
};

export const OptimizerPlaygroundLab: React.FC<OptimizerLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [landscape, setLandscape] = useState<LandscapeId>('ravine');
  const [primaryOpt, setPrimaryOpt] = useState<OptimizerType>('adam');
  const [compareOpt, setCompareOpt] = useState<OptimizerType>('sgd');
  const [lr, setLr] = useState(0.18);
  const [beta, setBeta] = useState(0.9);
  const [steps, setSteps] = useState(35);

  const spec = LANDSCAPES[landscape];
  const trajA = useMemo(
    () => simulateOptimizerTrajectory(landscape, primaryOpt, lr, beta, steps),
    [landscape, primaryOpt, lr, beta, steps]
  );
  const trajB = useMemo(
    () => simulateOptimizerTrajectory(landscape, compareOpt, lr, beta, steps),
    [landscape, compareOpt, lr, beta, steps]
  );

  const summaryA = useMemo(() => summarizeTrajectory(trajA), [trajA]);
  const summaryB = useMemo(() => summarizeTrajectory(trajB), [trajB]);
  const finalA = trajA[trajA.length - 1];
  const finalB = trajB[trajB.length - 1];

  useEffect(() => {
    if (finalA && finalA.loss < 0.05) {
      onValidationPass?.();
    }
  }, [finalA, onValidationPass]);

  useEffect(() => {
    onSnapshotChange({
      labId: 'optimizers',
      title: '2D Loss Landscape & Optimizer Comparison',
      selectedComponent: `${primaryOpt.toUpperCase()} vs ${compareOpt.toUpperCase()}`,
      summaryMetrics: {
        Landscape: spec.name,
        [`${primaryOpt}_FinalLoss`]: finalA.loss.toFixed(4),
        [`${compareOpt}_FinalLoss`]: finalB.loss.toFixed(4),
        Steps: steps,
      },
    });
  }, [spec.name, primaryOpt, compareOpt, finalA.loss, finalB.loss, steps, onSnapshotChange]);

  const toSvg = (x: number, y: number): [number, number] => [
    150 + (x / spec.bounds) * 125,
    150 - (y / spec.bounds) * 125,
  ];

  // Precompute contour elevation grid in warm dark studio tones
  const contourCells = useMemo(() => {
    const res = 22;
    const cells: { x: number; y: number; val: number }[] = [];
    for (let r = 0; r < res; r++) {
      for (let c = 0; c < res; c++) {
        const vx = -spec.bounds + (c / (res - 1)) * 2 * spec.bounds;
        const vy = spec.bounds - (r / (res - 1)) * 2 * spec.bounds;
        cells.push({ x: c, y: r, val: spec.evaluate(vx, vy) });
      }
    }
    return cells;
  }, [spec]);

  // Loss curve convergence chart scaling
  const maxChartLoss = Math.max(
    1.0,
    ...trajA.map((p) => p.loss),
    ...trajB.map((p) => p.loss)
  );
  const buildLossPath = (traj: typeof trajA) =>
    traj
      .map((pt, i) => {
        const cx = 24 + (i / Math.max(1, traj.length - 1)) * 260;
        const cy = 86 - Math.min(1, pt.loss / maxChartLoss) * 70;
        return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
      })
      .join(' ');

  return (
    <LabShell
      title="Level 8 · Optimization Landscape Playground"
      subtitle={spec.description}
      selectedComponent={`${primaryOpt.toUpperCase()} vs ${compareOpt.toUpperCase()}`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[var(--ink-2)]">{spec.formula}</span>
          <span className="font-mono tabular-nums">
            <strong className="text-[var(--teal)]">{primaryOpt.toUpperCase()}: {finalA.loss.toFixed(4)}</strong>
            {' · '}
            <strong className="text-[var(--amber)]">{compareOpt.toUpperCase()}: {finalB.loss.toFixed(4)}</strong>
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <svg
              viewBox="0 0 300 300"
              className="md:col-span-7 w-full max-w-[330px] mx-auto rounded-xl border border-[var(--line-strong)] overflow-hidden bg-[#1b1916]"
            >
              {contourCells.map((cell, idx) => {
                const size = 300 / 22;
                const norm = Math.min(1, Math.log1p(Math.max(0, cell.val)) / 3.2);
                const lightness = Math.round(14 + norm * 34);
                const hue = Math.round(170 - norm * 142);
                return (
                  <rect
                    key={idx}
                    x={cell.x * size}
                    y={cell.y * size}
                    width={size + 0.5}
                    height={size + 0.5}
                    fill={`hsl(${hue}, 38%, ${lightness}%)`}
                  />
                );
              })}

              {/* Origin crosshairs */}
              <line x1={150} y1={0} x2={150} y2={300} stroke="rgba(239,230,214,0.16)" strokeWidth={1} />
              <line x1={0} y1={150} x2={300} y2={150} stroke="rgba(239,230,214,0.16)" strokeWidth={1} />

              {/* Minimum star/target at (0,0) for convex/ravine */}
              <circle cx={150} cy={150} r={4} fill="none" stroke="#efe6d6" strokeWidth={1.2} strokeDasharray="2 2" />

              {/* Trajectory B (Comparison) */}
              <polyline
                fill="none"
                stroke="#e8834d"
                strokeWidth={2.1}
                strokeDasharray="4 2"
                points={trajB.map((pt) => toSvg(pt.x, pt.y).join(',')).join(' ')}
              />
              {/* Trajectory A (Primary) */}
              <polyline
                fill="none"
                stroke="#5eead4"
                strokeWidth={2.6}
                points={trajA.map((pt) => toSvg(pt.x, pt.y).join(',')).join(' ')}
              />

              {/* Start Marker */}
              <circle
                cx={toSvg(trajA[0].x, trajA[0].y)[0]}
                cy={toSvg(trajA[0].x, trajA[0].y)[1]}
                r={4.2}
                fill="#efe6d6"
                stroke="#1d1b18"
                strokeWidth={1.2}
              />
              {/* End Markers */}
              <circle
                cx={toSvg(finalB.x, finalB.y)[0]}
                cy={toSvg(finalB.x, finalB.y)[1]}
                r={4.5}
                fill="#e8834d"
                stroke="#1d1b18"
                strokeWidth={1.4}
              />
              <circle
                cx={toSvg(finalA.x, finalA.y)[0]}
                cy={toSvg(finalA.x, finalA.y)[1]}
                r={5.2}
                fill="#5eead4"
                stroke="#1d1b18"
                strokeWidth={1.4}
              />
            </svg>

            <div className="md:col-span-5 space-y-3 text-xs">
              <div className="studio-card-inset p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-[var(--teal)]">
                    Primary: {primaryOpt.toUpperCase()}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    -{summaryA.lossReductionPct.toFixed(0)}%
                  </span>
                </div>
                <div className="font-mono tabular-nums mt-1 text-[var(--ink)]">
                  Final Loss: <strong>{finalA.loss.toFixed(4)}</strong>
                </div>
                <div className="font-mono tabular-nums text-[var(--muted)] mt-0.5">
                  θ = ({finalA.x.toFixed(2)}, {finalA.y.toFixed(2)}) · Path {summaryA.pathLength.toFixed(2)}
                </div>
              </div>

              <div className="studio-card-inset p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-[var(--amber)]">
                    Compare: {compareOpt.toUpperCase()}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    {summaryB.oscillations} spikes
                  </span>
                </div>
                <div className="font-mono tabular-nums mt-1 text-[var(--ink)]">
                  Final Loss: <strong>{finalB.loss.toFixed(4)}</strong>
                </div>
                <div className="font-mono tabular-nums text-[var(--muted)] mt-0.5">
                  θ = ({finalB.x.toFixed(2)}, {finalB.y.toFixed(2)}) · Path {summaryB.pathLength.toFixed(2)}
                </div>
              </div>

              {/* Loss Convergence Sparkline */}
              <div className="studio-card-inset p-2.5">
                <div className="text-[10px] font-mono text-[var(--muted)] mb-1 flex justify-between">
                  <span>Loss Decay (Step 0 → {steps})</span>
                  <span>max {maxChartLoss.toFixed(1)}</span>
                </div>
                <svg viewBox="0 0 300 96" className="w-full rounded bg-[var(--paper)] border border-[var(--line)]">
                  <line x1={24} y1={86} x2={284} y2={86} stroke="var(--line-strong)" strokeWidth={1} />
                  <path d={buildLossPath(trajB)} fill="none" stroke="var(--amber)" strokeWidth={1.8} strokeDasharray="3 2" />
                  <path d={buildLossPath(trajA)} fill="none" stroke="var(--teal)" strokeWidth={2.2} />
                </svg>
              </div>

              {finalA.loss < 0.05 && (
                <div className="flex items-center gap-1.5 text-[var(--emerald)] font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Convergence threshold (&lt; 0.05) reached!</span>
                </div>
              )}
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-semibold">Objective: {spec.formula}</div>
          <div>
            Start: ({spec.startPoint[0]}, {spec.startPoint[1]}) · Steps: {steps} · η = {lr.toFixed(2)} · β = {beta.toFixed(2)}
          </div>
          <div className="text-[var(--teal)]">
            {primaryOpt.toUpperCase()}: {OPTIMIZER_EQUATIONS[primaryOpt]} · Loss {trajA[0].loss.toFixed(3)} → {finalA.loss.toFixed(4)}
          </div>
          <div className="text-[var(--amber)]">
            {compareOpt.toUpperCase()}: {OPTIMIZER_EQUATIONS[compareOpt]} · Loss {trajB[0].loss.toFixed(3)} → {finalB.loss.toFixed(4)}
          </div>
        </div>
      }
      computationalView={
        <div className="max-h-60 overflow-y-auto rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]">
          <table className="w-full text-left font-mono text-xs tabular-nums">
            <thead className="bg-[var(--card-2)] border-b border-[var(--line)] text-[var(--ink)]">
              <tr>
                <th className="px-3 py-2">Step</th>
                <th className="px-3 py-2">{primaryOpt.toUpperCase()} Loss</th>
                <th className="px-3 py-2">{compareOpt.toUpperCase()} Loss</th>
                <th className="px-3 py-2">‖∇‖ ({primaryOpt.toUpperCase()})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
              {trajA
                .map((pt, stepIdx) => ({ pt, stepIdx }))
                .filter(
                  ({ stepIdx }) =>
                    stepIdx % Math.max(1, Math.floor(steps / 8)) === 0 || stepIdx === trajA.length - 1
                )
                .map(({ pt, stepIdx }) => (
                  <tr key={stepIdx}>
                    <td className="px-3 py-1.5">{stepIdx}</td>
                    <td className="px-3 py-1.5 font-semibold text-[var(--teal)]">{pt.loss.toFixed(4)}</td>
                    <td className="px-3 py-1.5 text-[var(--amber)]">{trajB[stepIdx].loss.toFixed(4)}</td>
                    <td className="px-3 py-1.5">{pt.gradNorm.toFixed(3)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div>
            <div className="text-xs font-semibold text-[var(--muted)] mb-1.5">
              Quick Benchmark Comparisons
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLandscape('ravine');
                  setPrimaryOpt('adam');
                  setCompareOpt('sgd');
                  setLr(0.2);
                  setSteps(35);
                }}
                className="btn-studio px-2 py-1.5 text-[11px] font-semibold"
              >
                Ravine: Adam vs SGD
              </button>
              <button
                type="button"
                onClick={() => {
                  setLandscape('beale');
                  setPrimaryOpt('momentum');
                  setCompareOpt('sgd');
                  setLr(0.14);
                  setBeta(0.9);
                  setSteps(45);
                }}
                className="btn-studio px-2 py-1.5 text-[11px] font-semibold"
              >
                Curved: Momentum vs SGD
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">Loss Surface</label>
            <select
              value={landscape}
              onChange={(e) => setLandscape(e.target.value as LandscapeId)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {Object.values(LANDSCAPES).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Primary Optimizer (Teal)
            </label>
            <select
              value={primaryOpt}
              onChange={(e) => setPrimaryOpt(e.target.value as OptimizerType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {(['sgd', 'momentum', 'nesterov', 'adagrad', 'rmsprop', 'adam', 'adamw'] as OptimizerType[]).map(
                (o) => (
                  <option key={o} value={o}>
                    {o.toUpperCase()}
                  </option>
                )
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Comparison Optimizer (Amber)
            </label>
            <select
              value={compareOpt}
              onChange={(e) => setCompareOpt(e.target.value as OptimizerType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              {(['sgd', 'momentum', 'nesterov', 'adagrad', 'rmsprop', 'adam', 'adamw'] as OptimizerType[]).map(
                (o) => (
                  <option key={o} value={o}>
                    {o.toUpperCase()}
                  </option>
                )
              )}
            </select>
          </div>

          <SliderRow label="Learning Rate η" value={lr} min={0.02} max={0.45} step={0.01} onChange={setLr} />
          <SliderRow label="Momentum β" value={beta} min={0.5} max={0.98} step={0.02} onChange={setBeta} />
          <SliderRow label="Steps" value={steps} min={10} max={80} step={5} onChange={setSteps} />
        </div>
      }
    />
  );
};

interface TrainingFailureLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (type: 'cure-failure-pass' | 'exploration-complete') => void;
}

type FailureMode =
  | 'healthy'
  | 'lr-too-high'
  | 'lr-too-low'
  | 'vanishing-sigmoid'
  | 'exploding-lr'
  | 'overfit-noise'
  | 'zero-init';

type LiveCauseOption =
  | 'nominal'
  | 'lr-too-high'
  | 'lr-too-low'
  | 'vanishing-gradients'
  | 'exploding-gradients'
  | 'overfitting'
  | 'poor-initialization';

export const TrainingAndFailureLab: React.FC<TrainingFailureLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [labMode, setLabMode] = useState<'live-loop' | 'ten-scenarios'>('live-loop');
  const [selectedScenarioId, setSelectedScenarioId] = useState<FailureScenarioId>('overfitting');
  const [investigationReport, setInvestigationReport] = useState<FailureInvestigationReport | null>(() =>
    runFailureInvestigation('overfitting')
  );

  const [preset, setPreset] = useState<FailureMode>('healthy');
  const [activation, setActivation] = useState<ActivationType>('tanh');
  const [optimizer, setOptimizer] = useState<'adam' | 'sgd'>('adam');
  const [lr, setLr] = useState(0.08);
  const [l2Decay, setL2Decay] = useState(0.002);
  const [batchSize, setBatchSize] = useState(20);
  const [isRunning, setIsRunning] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [modelVersion, setModelVersion] = useState(0);
  const [sawFailureMode, setSawFailureMode] = useState(false);
  const [cureVerified, setCureVerified] = useState(false);
  const [liveGuess, setLiveGuess] = useState<LiveCauseOption | ''>('');
  const [liveGuessVerdict, setLiveGuessVerdict] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showCaseNamesInList, setShowCaseNamesInList] = useState(false);
  const exploredPassedRef = useRef(false);
  const curePassedRef = useRef(false);

  const [history, setHistory] = useState<
    { train: number; val: number; grad: number; l1Grad: number; outGrad: number; stepDelta: number }[]
  >([]);

  const layersRef = useRef<MLPLayer[]>(createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77));
  const memRef = useRef(createOptimizerMemory(layersRef.current));

  const dataset = useMemo(() => {
    const noise = preset === 'overfit-noise' ? 0.28 : 0.08;
    const count = preset === 'overfit-noise' ? 32 : 80;
    return generateDataset('moons', count, noise, 77);
  }, [preset]);

  const stepEpochs = (count: number) => {
    const trainPts = dataset.filter((p) => p.split === 'train');
    const batch = trainPts.slice(0, Math.min(batchSize, trainPts.length));
    const additions: {
      train: number;
      val: number;
      grad: number;
      l1Grad: number;
      outGrad: number;
      stepDelta: number;
    }[] = [];

    for (let k = 0; k < count; k++) {
      const beforeW = layersRef.current[0]?.weights[0]?.[0] ?? 0;
      const { gradNorm } = applyBatchTrainingStep(layersRef.current, memRef.current, batch, {
        learningRate: lr,
        lossType: 'bce',
        optimizer,
        l2Decay,
        gradClip: preset === 'exploding-lr' || lr > 0.8 ? 500 : 10,
      });
      const afterW = layersRef.current[0]?.weights[0]?.[0] ?? 0;
      const ev = evaluateDataset(layersRef.current, dataset, 'bce');
      const probe = batch[0] ?? dataset[0];
      const flow = computeGradientFlowStats(
        backpropSample(layersRef.current, probe.x, probe.y, 'bce')
      );
      additions.push({
        train: ev.trainLoss,
        val: ev.valLoss,
        grad: gradNorm,
        l1Grad: flow[0]?.weightGradNorm ?? gradNorm,
        outGrad: flow[flow.length - 1]?.weightGradNorm ?? gradNorm,
        stepDelta: Math.abs(afterW - beforeW),
      });
    }
    setHistory((prev) => [...prev, ...additions].slice(-60));
    setEpoch((e) => e + count);
  };

  const applyPreset = (mode: FailureMode) => {
    setIsRunning(false);
    setPreset(mode);
    setEpoch(0);
    setHistory([]);
    setLiveGuess('');
    setLiveGuessVerdict(null);
    if (mode === 'healthy') {
      setActivation('tanh');
      setOptimizer('adam');
      setLr(0.08);
      setL2Decay(0.002);
      layersRef.current = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77);
    } else if (mode === 'lr-too-high') {
      setSawFailureMode(true);
      setActivation('tanh');
      setOptimizer('sgd');
      setLr(2.4);
      setL2Decay(0);
      layersRef.current = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77);
    } else if (mode === 'lr-too-low') {
      setSawFailureMode(true);
      setActivation('tanh');
      setOptimizer('sgd');
      setLr(0.0008);
      setL2Decay(0);
      layersRef.current = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77);
    } else if (mode === 'exploding-lr') {
      setSawFailureMode(true);
      setActivation('relu');
      setOptimizer('sgd');
      setLr(1.6);
      setL2Decay(0);
      layersRef.current = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'large', 77);
    } else if (mode === 'vanishing-sigmoid') {
      setSawFailureMode(true);
      setActivation('sigmoid');
      setOptimizer('sgd');
      setLr(0.03);
      setL2Decay(0);
      layersRef.current = createMLP([2, 6, 6, 6, 6, 1], 'sigmoid', 'sigmoid', 'xavier', 77);
    } else if (mode === 'zero-init') {
      setSawFailureMode(true);
      setActivation('tanh');
      setOptimizer('adam');
      setLr(0.08);
      setL2Decay(0);
      layersRef.current = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'zeros', 77);
    } else {
      setSawFailureMode(true);
      setActivation('tanh');
      setOptimizer('adam');
      setLr(0.14);
      setL2Decay(0);
      layersRef.current = createMLP([2, 12, 12, 1], 'tanh', 'sigmoid', 'xavier', 77);
    }
    memRef.current = createOptimizerMemory(layersRef.current);
    setModelVersion((v) => v + 1);
  };

  const applyRecommendedCure = () => {
    setIsRunning(false);
    setSawFailureMode(true);
    setActivation('tanh');
    setOptimizer('adam');
    setLr(0.08);
    setL2Decay(0.006);
    layersRef.current = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77);
    memRef.current = createOptimizerMemory(layersRef.current);
    setEpoch(0);
    setHistory([]);
    setLiveGuess('');
    setLiveGuessVerdict(null);
    setModelVersion((v) => v + 1);
  };

  const rebuildWithActivation = (nextAct: ActivationType) => {
    setIsRunning(false);
    setActivation(nextAct);
    const sizes = layersRef.current.map((l) => l.inSize);
    sizes.push(layersRef.current[layersRef.current.length - 1].outSize);
    layersRef.current = createMLP(
      sizes,
      nextAct,
      'sigmoid',
      nextAct === 'relu' || nextAct === 'leaky_relu' ? 'he' : 'xavier',
      77
    );
    memRef.current = createOptimizerMemory(layersRef.current);
    setEpoch(0);
    setHistory([]);
    setModelVersion((v) => v + 1);
  };

  const handleSelectScenario = (id: FailureScenarioId) => {
    setSelectedScenarioId(id);
    const rep = runFailureInvestigation(id);
    setInvestigationReport(rep);
    onValidationPass?.('exploration-complete');
  };

  useEffect(() => {
    if (!isRunning || labMode !== 'live-loop') return;
    const timer = window.setInterval(() => {
      stepEpochs(1);
    }, 80);
    return () => window.clearInterval(timer);
  });

  const latestEv = useMemo(
    () => evaluateDataset(layersRef.current, dataset, 'bce'),
    [dataset, epoch, modelVersion]
  );
  const latestPoint = history[history.length - 1];
  const latestGrad = latestPoint?.grad ?? 0;

  const currentLiveLayerFlow = useMemo(() => {
    const probe = dataset[0];
    if (!probe) return [];
    return computeGradientFlowStats(backpropSample(layersRef.current, probe.x, probe.y, 'bce'));
  }, [dataset, epoch, modelVersion]);

  const l1SymmetryZero = useMemo(() => {
    const w0 = layersRef.current[0]?.weights ?? [];
    return w0.length > 0 && w0.every((row) => row.every((v) => Math.abs(v) < 1e-7));
  }, [epoch, modelVersion]);

  // Ground-truth physical state computed strictly from live simulation behavior (used ONLY to evaluate the learner's own determination!)
  const actualLiveCondition: LiveCauseOption = useMemo(() => {
    if (l1SymmetryZero) return 'poor-initialization';
    if (!Number.isFinite(latestEv.trainLoss) || latestGrad > 8 || (preset === 'exploding-lr' && lr > 0.8)) {
      return 'exploding-gradients';
    }
    if (lr >= 1.2 && optimizer === 'sgd') {
      return 'lr-too-high';
    }
    if (lr <= 0.005) {
      return 'lr-too-low';
    }
    if (
      (currentLiveLayerFlow.length >= 4 &&
        (currentLiveLayerFlow[0]?.weightGradNorm ?? 1) <
          (currentLiveLayerFlow[currentLiveLayerFlow.length - 1]?.weightGradNorm ?? 1) * 0.15) ||
      (preset === 'vanishing-sigmoid' && activation === 'sigmoid')
    ) {
      return 'vanishing-gradients';
    }
    if (
      (history.length >= 8 && latestEv.valLoss - latestEv.trainLoss > 0.12) ||
      (preset === 'overfit-noise' && l2Decay === 0)
    ) {
      return 'overfitting';
    }
    return 'nominal';
  }, [l1SymmetryZero, latestEv, latestGrad, preset, lr, optimizer, currentLiveLayerFlow, activation, history.length, l2Decay]);

  const handleVerifyLiveGuess = () => {
    if (!liveGuess) {
      setLiveGuessVerdict({ ok: false, msg: 'Select the cause you inferred from the live evidence first.' });
      return;
    }
    if (epoch < 3) {
      setLiveGuessVerdict({
        ok: false,
        msg: 'Run at least +10 epochs first so you have training trajectory evidence to inspect.',
      });
      return;
    }
    if (liveGuess === actualLiveCondition) {
      setLiveGuessVerdict({
        ok: true,
        msg: `Confirmed (${actualLiveCondition}): Your diagnosis matches the measured loss trajectory and layer gradients.`,
      });
      onValidationPass?.('exploration-complete');
    } else {
      setLiveGuessVerdict({
        ok: false,
        msg: `Evidence mismatch: Inspect Gen Gap (${(latestEv.valLoss - latestEv.trainLoss).toFixed(3)}), L1 ‖∇W₁‖ (${(currentLiveLayerFlow[0]?.weightGradNorm ?? 0).toFixed(5)}), Out ‖∇W‖ (${(currentLiveLayerFlow[currentLiveLayerFlow.length - 1]?.weightGradNorm ?? 0).toFixed(5)}), and total ‖∇W‖ (${latestGrad.toFixed(4)}).`,
      });
    }
  };

  useEffect(() => {
    if (history.length >= 15 && !exploredPassedRef.current) {
      exploredPassedRef.current = true;
      onValidationPass?.('exploration-complete');
    }
    if (
      sawFailureMode &&
      latestEv.valAcc >= 0.88 &&
      epoch >= 10 &&
      l2Decay >= 0.002 &&
      activation !== 'sigmoid' &&
      !curePassedRef.current
    ) {
      curePassedRef.current = true;
      setCureVerified(true);
      onValidationPass?.('cure-failure-pass');
    }
  }, [history.length, sawFailureMode, latestEv.valAcc, epoch, l2Decay, activation, onValidationPass]);

  useEffect(() => {
    const liveLayers = layersRef.current.map((layer, idx) => ({
      id: `trn-l${idx + 1}`,
      label: idx === layersRef.current.length - 1 ? `Output L${idx + 1}` : `Hidden L${idx + 1}`,
      inFeatures: layer.inSize,
      outFeatures: layer.outSize,
      activation: layer.activation,
      connections: layer.inSize * layer.outSize,
    }));
    const liveTopo = `[${layersRef.current[0]?.inSize ?? 2}, ${layersRef.current.map((l) => l.outSize).join(', ')}]`;
    onSnapshotChange({
      labId: 'training-failure',
      title: 'Training Lifecycle & Forensic Failure Laboratory',
      selectedComponent:
        labMode === 'live-loop'
          ? `Live Run (${activation}, ${optimizer}, η=${lr})`
          : `Forensic Case (${selectedScenarioId})`,
      summaryMetrics:
        labMode === 'live-loop'
          ? {
              Epoch: epoch,
              Activation: activation,
              Optimizer: optimizer.toUpperCase(),
              TrainLoss: latestEv.trainLoss.toFixed(4),
              ValLoss: latestEv.valLoss.toFixed(4),
              ValAcc: `${(latestEv.valAcc * 100).toFixed(1)}%`,
              GradNorm: latestGrad.toFixed(4),
            }
          : {
              Case: selectedScenarioId,
              FailureMetric: investigationReport?.failure.primaryMetricValue ?? '—',
              CuredMetric: investigationReport?.cured.primaryMetricValue ?? '—',
              CuredValAcc: investigationReport
                ? `${(investigationReport.cured.valAcc * 100).toFixed(1)}%`
                : '—',
            },
      architectureLayers: liveLayers,
      architectureTopology: liveTopo,
    });
  }, [
    labMode,
    activation,
    optimizer,
    lr,
    epoch,
    modelVersion,
    latestEv,
    latestGrad,
    selectedScenarioId,
    investigationReport,
    onSnapshotChange,
  ]);

  return (
    <LabShell
      title="Levels 9 & 10 · Forensic Training & Failure Investigation Laboratory"
      subtitle="Investigate raw training curves, layer-wise gradients, and data audits to determine root causes—no auto-spoiled warnings"
      selectedComponent={
        labMode === 'live-loop'
          ? `Live Loop (${epoch} epochs)`
          : investigationReport?.scenario.blindCaseLabel ?? selectedScenarioId
      }
      banner={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setLabMode('live-loop')}
                className={`px-3 py-1 font-semibold whitespace-nowrap shrink-0 ${
                  labMode === 'live-loop' ? 'btn-pop' : 'btn-studio'
                }`}
              >
                01. Live Experiment Sandbox
              </button>
              <button
                type="button"
                onClick={() => setLabMode('ten-scenarios')}
                className={`px-3 py-1 font-semibold whitespace-nowrap shrink-0 ${
                  labMode === 'ten-scenarios' ? 'btn-pop' : 'btn-studio'
                }`}
              >
                02. Forensic Failure Case Lab ({FAILURE_SCENARIOS.length} Cases)
              </button>
            </div>
            <span className="font-mono tabular-nums text-[var(--muted)]">
              {labMode === 'live-loop'
                ? `Epoch ${epoch} · Train Acc ${(latestEv.trainAcc * 100).toFixed(1)}% · Val Acc ${(latestEv.valAcc * 100).toFixed(1)}%`
                : `${FAILURE_SCENARIOS.length} Controlled Failure Cases`}
            </span>
          </div>
          {labMode === 'live-loop' && (
            <div className="text-[11px] font-mono tabular-nums text-[var(--ink-2)]">
              Telemetry Monitor: Gen Gap = {(latestEv.valLoss - latestEv.trainLoss).toFixed(3)} · L1 ‖∇W₁‖₂ ={' '}
              {(currentLiveLayerFlow[0]?.weightGradNorm ?? 0).toFixed(5)} · Out ‖∇W‖₂ ={' '}
              {(currentLiveLayerFlow[currentLiveLayerFlow.length - 1]?.weightGradNorm ?? 0).toFixed(5)} · Investigate evidence below to determine cause.
            </div>
          )}
        </div>
      }
      visualView={
        labMode === 'live-loop' ? (
          <div className="space-y-4">
            <svg
              viewBox="0 0 440 190"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
            >
              <line x1={32} y1={164} x2={420} y2={164} stroke="var(--muted)" strokeWidth={1.1} />
              <line x1={32} y1={16} x2={32} y2={164} stroke="var(--muted)" strokeWidth={1.1} />
              {history.length > 1 &&
                (() => {
                  const maxL = Math.max(1.2, ...history.map((h) => Math.max(h.train, h.val)));
                  const maxG = Math.max(1.0, ...history.map((h) => h.grad));
                  const mapX = (i: number) => 32 + (i / Math.max(1, history.length - 1)) * 384;
                  const mapY = (v: number) => 164 - Math.min(1, v / maxL) * 142;
                  const mapGradY = (g: number) => 164 - Math.min(1, g / maxG) * 130;
                  const trainPath = history
                    .map((h, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(h.train).toFixed(1)}`)
                    .join(' ');
                  const valPath = history
                    .map((h, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(h.val).toFixed(1)}`)
                    .join(' ');
                  const gradPath = history
                    .map((h, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapGradY(h.grad).toFixed(1)}`)
                    .join(' ');
                  return (
                    <>
                      <path
                        d={gradPath}
                        fill="none"
                        stroke="var(--violet)"
                        strokeWidth={1.4}
                        strokeOpacity={0.55}
                      />
                      <path d={trainPath} fill="none" stroke="var(--teal)" strokeWidth={2.4} />
                      <path
                        d={valPath}
                        fill="none"
                        stroke="var(--amber)"
                        strokeWidth={2.2}
                        strokeDasharray="4 2"
                      />
                    </>
                  );
                })()}
              <text x={295} y={24} style={{ fill: 'var(--teal)' }} className="text-[10px] font-mono font-bold">
                ── Train Loss
              </text>
              <text x={295} y={37} style={{ fill: 'var(--amber)' }} className="text-[10px] font-mono font-bold">
                -- Val Loss
              </text>
              <text x={295} y={50} style={{ fill: 'var(--violet)' }} className="text-[10px] font-mono">
                ── ‖∇W‖₂
              </text>
            </svg>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Train Loss</div>
                <div className="text-base font-bold text-[var(--teal)] mt-0.5">
                  {latestEv.trainLoss.toFixed(4)}
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Val Loss</div>
                <div className="text-base font-bold text-[var(--amber)] mt-0.5">
                  {latestEv.valLoss.toFixed(4)}
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Gen Gap</div>
                <div className="text-base font-bold text-[var(--ink)] mt-0.5">
                  {(latestEv.valLoss - latestEv.trainLoss).toFixed(4)}
                </div>
              </div>
              <div className="studio-card-inset p-3">
                <div className="text-[var(--muted)]">Step Δw₀</div>
                <div className="text-base font-bold text-[var(--violet)] mt-0.5">
                  {(latestPoint?.stepDelta ?? 0).toFixed(5)}
                </div>
              </div>
            </div>

            {/* Per-Layer Gradient Flow Telemetry (Raw Evidence) */}
            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  Per-Layer Gradient Evidence (‖∇W‖₂ &amp; mean |f&apos;(z)|)
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  {layersRef.current.length} layers
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                {currentLiveLayerFlow.map((lf) => (
                  <div key={lf.layerIndex} className="p-2 rounded bg-[var(--paper)] border border-[var(--line)]">
                    <div className="font-bold text-[var(--ink)]">
                      Layer {lf.layerIndex + 1} ({layersRef.current[lf.layerIndex]?.activation})
                    </div>
                    <div className="text-[var(--violet)]">‖∇W‖₂ = {lf.weightGradNorm.toFixed(5)}</div>
                    <div className="text-[var(--muted)]">mean |f&apos;(z)| = {lf.meanLocalDeriv.toFixed(3)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Investigator Determination Prompt */}
            <div className="studio-card-inset p-3.5 space-y-2.5 text-xs">
              <div className="font-display font-bold text-[var(--ink)]">
                Investigate Live Evidence &amp; Determine Cause
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Live loop diagnosis selection"
                  value={liveGuess}
                  onChange={(e) => {
                    setLiveGuess(e.target.value as LiveCauseOption | '');
                    setLiveGuessVerdict(null);
                  }}
                  className="flex-1 min-w-[220px] px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="">Inspect curves &amp; layer gradients, then select cause...</option>
                  <option value="nominal">Nominal healthy convergence</option>
                  <option value="lr-too-high">Learning rate too high (oscillation / divergence)</option>
                  <option value="lr-too-low">Learning rate too low (slow step size)</option>
                  <option value="vanishing-gradients">Vanishing gradients (early-layer attenuation)</option>
                  <option value="exploding-gradients">Exploding gradients (unstable spikes)</option>
                  <option value="overfitting">Overfitting (memorizing noise / rising val loss)</option>
                  <option value="poor-initialization">Poor initialization (zero symmetry lock)</option>
                </select>
                <button
                  type="button"
                  onClick={handleVerifyLiveGuess}
                  className="btn-pop px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Verify Cause
                </button>
              </div>
              {liveGuessVerdict && (
                <div
                  className={`font-semibold ${
                    liveGuessVerdict.ok ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                  }`}
                >
                  {liveGuessVerdict.ok ? '● ' : '▲ '}
                  {liveGuessVerdict.msg}
                </div>
              )}
            </div>
          </div>
        ) : (
          investigationReport && (
            <FailureInvestigationPanel
              key={selectedScenarioId}
              report={investigationReport}
              selectedScenarioId={selectedScenarioId}
              onValidatedDiagnosis={() => onValidationPass?.('exploration-complete')}
              onInterventionPassed={() => onValidationPass?.('cure-failure-pass')}
            />
          )
        )
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          {labMode === 'live-loop' ? (
            <>
              <div className="text-[var(--ink)] font-semibold">
                Regularized Objective: L_total = L_BCE(ŷ, y) + ({l2Decay.toFixed(3)} / 2) Σ W²
              </div>
              <div>
                Weight Update: W ← W(1 − {lr.toFixed(4)}×{l2Decay.toFixed(4)}) − {lr.toFixed(4)}·g_opt
              </div>
              <div>
                Split: {dataset.filter((d) => d.split === 'train').length} train /{' '}
                {dataset.filter((d) => d.split === 'val').length} validation samples
              </div>
            </>
          ) : (
            investigationReport && (
              <>
                <div className="text-[var(--ink)] font-semibold">
                  Forensic Telemetry Summary (Unlabeled Incident vs Reference Baseline)
                </div>
                <div>
                  Incident Train/Val Loss: {investigationReport.failure.trainLoss.toFixed(4)} /{' '}
                  {investigationReport.failure.valLoss.toFixed(4)}
                </div>
                <div>
                  Incident Train/Val Acc: {(investigationReport.failure.trainAcc * 100).toFixed(1)}% /{' '}
                  {(investigationReport.failure.valAcc * 100).toFixed(1)}%
                </div>
                <div>
                  Audit Mean Shift ‖Δμ‖: {investigationReport.failureDataAudit.meanShiftNorm} · Minority Recall:{' '}
                  {(investigationReport.failureDataAudit.minorityRecall * 100).toFixed(0)}%
                </div>
              </>
            )
          )}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          {labMode === 'live-loop' ? (
            <>
              <div>
                Mini-Batch Size: {batchSize} · Depth: {layersRef.current.length} layers · Hidden Activation:{' '}
                {layersRef.current[0]?.activation} · Optimizer: {optimizer.toUpperCase()}
              </div>
              <div className="text-[var(--ink)]">
                Train Accuracy: <strong>{(latestEv.trainAcc * 100).toFixed(1)}%</strong> · Val Accuracy:{' '}
                <strong className="text-[var(--emerald)]">{(latestEv.valAcc * 100).toFixed(1)}%</strong>
              </div>
            </>
          ) : (
            <div>
              Recorded Epochs: {investigationReport?.failureEpochCurve.length ?? 0} · Layers Profiled:{' '}
              {investigationReport?.failureLayerTelemetry.length ?? 0} · Eval Samples:{' '}
              {investigationReport?.failureDataAudit.evalSamples ?? 0}
            </div>
          )}
        </div>
      }
      controls={
        labMode === 'live-loop' ? (
          <div className="space-y-3.5">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold ${
                  isRunning
                    ? 'btn-studio border-[var(--amber)] text-[var(--amber)]'
                    : 'btn-pop'
                }`}
              >
                {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isRunning ? 'Pause' : 'Start Training'}
              </button>
              <button
                type="button"
                onClick={() => stepEpochs(10)}
                className="btn-studio px-2.5 py-2 text-xs font-mono font-semibold inline-flex items-center gap-1"
                title="Run 10 epochs"
              >
                <StepForward className="w-3.5 h-3.5" />
                +10
              </button>
              <button
                type="button"
                onClick={() => applyPreset(preset)}
                className="btn-studio p-2"
                title="Reset preset"
                aria-label="Reset preset"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <div className="text-xs font-semibold text-[var(--muted)] mb-1.5">
                Failure Injection Presets
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'healthy' as const, label: 'Healthy Baseline' },
                  { id: 'lr-too-high' as const, label: 'LR Too High' },
                  { id: 'lr-too-low' as const, label: 'LR Too Low' },
                  { id: 'vanishing-sigmoid' as const, label: 'Vanishing Sigmoid' },
                  { id: 'exploding-lr' as const, label: 'Exploding Grads' },
                  { id: 'overfit-noise' as const, label: 'Overfit Noise' },
                  { id: 'zero-init' as const, label: 'Zero Symmetry Init' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium text-left flex items-center gap-1 ${
                      preset === p.id ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {p.id !== 'healthy' && <AlertTriangle className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {preset !== 'healthy' && (
              <button
                type="button"
                onClick={applyRecommendedCure}
                className="btn-studio w-full py-2 px-3 text-xs font-semibold border-[var(--emerald)] text-[var(--emerald)] inline-flex items-center justify-center gap-1.5"
              >
                <Wrench className="w-3.5 h-3.5" />
                Apply Baseline Cure (Tanh + Adam + L2)
              </button>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
                Hidden Activation
              </label>
              <select
                value={activation}
                onChange={(e) => rebuildWithActivation(e.target.value as ActivationType)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
              >
                <option value="tanh">Tanh</option>
                <option value="leaky_relu">Leaky ReLU</option>
                <option value="relu">ReLU</option>
                <option value="sigmoid">Sigmoid</option>
              </select>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-2)]">Optimizer</span>
              <div className="flex gap-1.5">
                {(['adam', 'sgd'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOptimizer(opt)}
                    className={`px-3 py-1 font-mono uppercase text-xs ${
                      optimizer === opt ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow label="Learning Rate η" value={lr} min={0.001} max={2.5} step={0.02} onChange={setLr} />
            <SliderRow
              label="L2 Weight Decay λ"
              value={l2Decay}
              min={0}
              max={0.05}
              step={0.002}
              onChange={setL2Decay}
            />
            <SliderRow label="Mini-Batch Size" value={batchSize} min={4} max={60} step={4} onChange={setBatchSize} />

            {cureVerified && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--emerald)] pt-1">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Failure diagnosed &amp; cured (Val Acc ≥ 88%)</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--muted)]">
                Select Investigation Case ({FAILURE_SCENARIOS.length})
              </span>
              <button
                type="button"
                onClick={() => setShowCaseNamesInList((v) => !v)}
                className="text-[11px] font-mono text-[var(--teal)] hover:underline"
              >
                {showCaseNamesInList ? 'Hide Labels' : 'Show Labels'}
              </button>
            </div>
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
              {FAILURE_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleSelectScenario(sc.id)}
                  className={`w-full text-left px-2.5 py-2 text-xs transition-colors ${
                    selectedScenarioId === sc.id ? 'btn-pop font-semibold' : 'btn-studio text-[var(--ink-2)]'
                  }`}
                >
                  <div className="truncate">
                    {showCaseNamesInList ? sc.title : sc.blindCaseLabel}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--muted)]">
                    {showCaseNamesInList ? sc.investigateQuestion : sc.category}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )
      }
    />
  );
};

