import React, { useState, useEffect, useRef } from 'react';
import { LabShell } from './LabShell';
import {
  dotProduct2D,
  vectorNorm2D,
  cosineSimilarity2D,
  vectorProjection2D,
  vectorAngleDegrees2D,
  transformPoint2x2,
  matrixEigenvalues2x2,
  finiteDifferenceDerivative,
  shannonEntropy,
  crossEntropyBits,
  klDivergenceBits,
} from '../../engine/mathLab';
import { SimulationSnapshot } from '../../types/academy';
import { CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';

interface EcosystemLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

interface ScenarioItem {
  id: string;
  title: string;
  dataType: string;
  unstructuredComplexity: number; // 0..1
  dataScale: number; // 0..1
  determinismRequirement: number; // 0..1
  whyNeural: string;
  nonNeuralLimit: string;
  paramsExample: string;
}

const ECOSYSTEM_SCENARIOS: ScenarioItem[] = [
  {
    id: 'xray',
    title: 'Chest X-Ray Pneumonia Triage',
    dataType: '1024×1024 grayscale pixels · 120,000 labeled scans',
    unstructuredComplexity: 0.95,
    dataScale: 0.85,
    determinismRequirement: 0.2,
    whyNeural: 'Convolutional neural networks extract spatial edges, lung opacities, and anatomical textures hierarchically without brittle pixel rules.',
    nonNeuralLimit: 'Explicit if/else pixel thresholds fail immediately under patient rotation, exposure differences, and rib overlap.',
    paramsExample: 'ResNet-50 (~25.6M parameters)',
  },
  {
    id: 'ledger',
    title: 'Double-Entry Tax & Ledger Calculation',
    dataType: 'Exact deterministic arithmetic · strict statutory rules',
    unstructuredComplexity: 0.05,
    dataScale: 0.25,
    determinismRequirement: 0.98,
    whyNeural: 'Statistical approximators introduce rounding/hallucination risk where 100.00% deterministic exactness is legally required.',
    nonNeuralLimit: 'Deterministic code is exact, auditable, fast, and requires zero training data.',
    paramsExample: '0 learned parameters (Pure deterministic logic)',
  },
  {
    id: 'churn',
    title: 'SaaS Subscription Churn (12 Tabular Columns)',
    dataType: '8,000 structured rows · tenure, monthly spend, support tickets',
    unstructuredComplexity: 0.35,
    dataScale: 0.45,
    determinismRequirement: 0.2,
    whyNeural: 'Deep MLPs can fit this, but gradient-boosted trees or logistic regression generalize cleanly with far less tuning and clear feature importance.',
    nonNeuralLimit: 'Static manual thresholds ("tenure < 3 months") miss nonlinear interactions between ticket spike and billing tier.',
    paramsExample: 'Logistic / GBDT (~12–500 parameters)',
  },
  {
    id: 'translation',
    title: 'Real-Time Technical Document Translation',
    dataType: 'Unstructured multilingual text sequences · long-range context',
    unstructuredComplexity: 0.98,
    dataScale: 0.95,
    determinismRequirement: 0.15,
    whyNeural: 'Transformer self-attention maps context-dependent word meanings across entire paragraphs.',
    nonNeuralLimit: 'Phrase-lookup dictionaries fail on grammar reordering, idioms, and polysemy.',
    paramsExample: 'Transformer Encoder-Decoder (100M–7B parameters)',
  },
];

export const EcosystemLab: React.FC<EcosystemLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [selectedId, setSelectedId] = useState<string>('xray');
  const [exploredIds, setExploredIds] = useState<string[]>(['xray']);
  const [activeLayer, setActiveLayer] = useState<'AI' | 'ML' | 'NN' | 'DL'>('DL');
  const [unstructured, setUnstructured] = useState(ECOSYSTEM_SCENARIOS[0].unstructuredComplexity);
  const [dataScale, setDataScale] = useState(ECOSYSTEM_SCENARIOS[0].dataScale);
  const [determinism, setDeterminism] = useState(ECOSYSTEM_SCENARIOS[0].determinismRequirement);
  const validatedRef = useRef(false);

  const scenario = ECOSYSTEM_SCENARIOS.find((s) => s.id === selectedId) ?? ECOSYSTEM_SCENARIOS[0];

  // Real logistic suitability calculation from task feature weights
  const suitZ = 3.6 * unstructured + 2.8 * dataScale - 5.2 * determinism - 1.4;
  const suitabilityProb = 1 / (1 + Math.exp(-suitZ));
  const suitabilityScore = Math.round(suitabilityProb * 100);
  const computedRecommendation: 'Rule Engine' | 'Classical ML (Trees / Linear)' | 'Deep Neural Network' =
    suitabilityScore < 30
      ? 'Rule Engine'
      : suitabilityScore <= 70
        ? 'Classical ML (Trees / Linear)'
        : 'Deep Neural Network';

  const handleSelectScenario = (id: string) => {
    const next = ECOSYSTEM_SCENARIOS.find((s) => s.id === id) ?? ECOSYSTEM_SCENARIOS[0];
    setSelectedId(id);
    setUnstructured(next.unstructuredComplexity);
    setDataScale(next.dataScale);
    setDeterminism(next.determinismRequirement);
    setExploredIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  useEffect(() => {
    if (exploredIds.length >= 3 && !validatedRef.current) {
      validatedRef.current = true;
      onValidationPass?.();
    }
  }, [exploredIds.length, onValidationPass]);

  useEffect(() => {
    onSnapshotChange({
      labId: 'ecosystem',
      title: 'AI Learning Ecosystem & Suitability Explorer',
      selectedComponent: `${scenario.title} (${activeLayer})`,
      summaryMetrics: {
        Scenario: scenario.title,
        Recommended: computedRecommendation,
        NeuralSuitability: `${suitabilityScore}%`,
        Explored: `${exploredIds.length}/${ECOSYSTEM_SCENARIOS.length}`,
      },
    });
  }, [scenario, activeLayer, computedRecommendation, suitabilityScore, exploredIds.length, onSnapshotChange]);

  const layerDescriptions: Record<'AI' | 'ML' | 'NN' | 'DL', string> = {
    AI: 'Artificial Intelligence: Any engineered system exhibiting adaptive goal-directed behavior (includes symbolic search, planners, and ML).',
    ML: 'Machine Learning: Algorithms that improve performance on task T with experience E without explicit per-case rules.',
    NN: 'Neural Networks: Parameterized graphs of weighted sums and nonlinear activations inspired loosely by biological synapses.',
    DL: 'Deep Learning: Multi-layer neural networks learning hierarchical representations end-to-end from raw unstructured data.',
  };

  return (
    <LabShell
      title="Level 0 · AI Learning Ecosystem Explorer"
      subtitle={`Explored ${exploredIds.length}/${ECOSYSTEM_SCENARIOS.length} problem archetypes (evaluate ≥ 3 to pass)`}
      selectedComponent={scenario.title}
      visualView={
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <svg viewBox="0 0 360 280" className="w-full max-w-[360px] mx-auto">
              {[
                { key: 'AI' as const, r: 124, cy: 140, label: 'Artificial Intelligence', yText: 38, stroke: 'var(--sand)', fill: 'var(--sand-soft)' },
                { key: 'ML' as const, r: 96, cy: 152, label: 'Machine Learning', yText: 76, stroke: 'var(--teal)', fill: 'var(--teal-soft)' },
                { key: 'NN' as const, r: 68, cy: 164, label: 'Neural Networks', yText: 114, stroke: 'var(--emerald)', fill: 'var(--emerald-soft)' },
                { key: 'DL' as const, r: 40, cy: 176, label: 'Deep Learning', yText: 180, stroke: 'var(--amber)', fill: 'var(--amber-soft)' },
              ].map((ring) => {
                const isSelected = activeLayer === ring.key;
                return (
                  <g
                    key={ring.key}
                    onClick={() => setActiveLayer(ring.key)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={180}
                      cy={ring.cy}
                      r={ring.r}
                      fill={ring.fill}
                      stroke={ring.stroke}
                      strokeWidth={isSelected ? 2.6 : 1.3}
                    />
                    <text
                      x={180}
                      y={ring.yText}
                      textAnchor="middle"
                      style={{ fill: 'var(--ink)' }}
                      className="text-[11px] font-display font-bold select-none"
                    >
                      {ring.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="space-y-3">
              <div className="studio-card-inset p-4">
                <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--teal)] mb-1">
                  Active Scope · {activeLayer}
                </div>
                <p className="text-sm text-[var(--ink-2)] leading-relaxed">
                  {layerDescriptions[activeLayer]}
                </p>
              </div>

              <div className="studio-card-inset p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-display font-bold text-[var(--ink)]">
                    {scenario.title}
                  </span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[var(--teal)]">
                    NN Fit: {suitabilityScore}%
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)] mb-3">
                  {scenario.dataType} · Recommended:{' '}
                  <strong className="text-[var(--ink)]">{computedRecommendation}</strong>
                </p>
                <div className="w-full h-2.5 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden mb-3">
                  <div
                    className={`h-full transition-all duration-200 ${
                      suitabilityScore > 75
                        ? 'bg-[var(--emerald)]'
                        : suitabilityScore > 30
                          ? 'bg-[var(--amber)]'
                          : 'bg-rose-600'
                    }`}
                    style={{ width: `${suitabilityScore}%` }}
                  />
                </div>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  {scenario.whyNeural}
                </p>
              </div>
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="space-y-4">
          <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-1.5 text-[var(--ink)] tabular-nums">
            <div className="text-xs text-[var(--muted)] mb-1">Live Suitability Classifier</div>
            <div>z = 3.6·u + 2.8·d − 5.2·r − 1.4</div>
            <div>
              z = 3.6({unstructured.toFixed(2)}) + 2.8({dataScale.toFixed(2)}) − 5.2({determinism.toFixed(2)}) − 1.4 ={' '}
              <strong>{suitZ.toFixed(3)}</strong>
            </div>
            <div>
              P(Deep Neural Fit) = σ(z) = <strong>{(suitabilityProb * 100).toFixed(1)}%</strong> → {computedRecommendation}
            </div>
            <div className="pt-2 border-t border-[var(--line)] text-xs text-[var(--ink-2)]">
              Rule: y = H(x) · ML: y = f(φ(x); θ) · Deep: y = (f_L ∘ … ∘ f_1)(x; θ)
            </div>
          </div>
          <div className="text-sm text-[var(--ink-2)] leading-relaxed">
            <strong>Selected Task Profile:</strong> {scenario.paramsExample}. Adjust the task property sliders on the right to observe how unstructured data complexity, sample scale, and strict determinism shift the logistic suitability score.
          </div>
        </div>
      }
      computationalView={
        <div className="space-y-3 text-sm">
          <div className="studio-card-inset p-4">
            <div className="font-display font-bold text-[var(--ink)] mb-1">
              Why Naive Non-Neural Rules Fail / Succeed Here
            </div>
            <p className="text-[var(--ink-2)]">{scenario.nonNeuralLimit}</p>
          </div>
          <div className="studio-card-inset p-4 font-mono text-xs space-y-1 text-[var(--ink)] tabular-nums">
            <div>Input Space: {scenario.dataType}</div>
            <div>Computed Architecture Fit: {computedRecommendation} ({suitabilityScore}%)</div>
            <div>Parameter Scale: {scenario.paramsExample}</div>
          </div>
        </div>
      }
      controls={
        <div className="space-y-3">
          <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
            Select Problem Archetype
          </div>
          <div className="space-y-2">
            {ECOSYSTEM_SCENARIOS.map((item) => {
              const active = item.id === selectedId;
              const visited = exploredIds.includes(item.id);
              const itemZ =
                3.6 * item.unstructuredComplexity +
                2.8 * item.dataScale -
                5.2 * item.determinismRequirement -
                1.4;
              const itemPct = Math.round((1 / (1 + Math.exp(-itemZ))) * 100);
              const itemRec =
                itemPct < 30 ? 'Rule Engine' : itemPct <= 70 ? 'Classical ML' : 'Deep Neural Network';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectScenario(item.id)}
                  className={`w-full text-left p-2.5 transition-colors ${
                    active ? 'btn-pop' : 'studio-card-inset hover:border-[var(--ink)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ink)]">
                      {item.title}
                    </span>
                    {visited && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--emerald)] shrink-0" />}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5 font-normal font-mono tabular-nums">
                    {itemRec} · {itemPct}%
                  </div>
                </button>
              );
            })}
          </div>
          <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
            <SliderRow
              label="Unstructured Signal (u)"
              value={unstructured}
              min={0}
              max={1}
              step={0.05}
              onChange={setUnstructured}
            />
            <SliderRow
              label="Dataset Scale (d)"
              value={dataScale}
              min={0}
              max={1}
              step={0.05}
              onChange={setDataScale}
            />
            <SliderRow
              label="Exact Rule Determinism (r)"
              value={determinism}
              min={0}
              max={1}
              step={0.05}
              onChange={setDeterminism}
            />
          </div>
          {exploredIds.length >= 3 ? (
            <div className="flex items-center gap-2 text-xs text-[var(--emerald)] font-medium pt-1">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Practical check satisfied ({exploredIds.length} scenarios analyzed).</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[var(--amber)] font-medium pt-1">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Inspect {3 - exploredIds.length} more problem archetypes to validate understanding.</span>
            </div>
          )}
        </div>
      }
    />
  );
};

interface MathLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: () => void;
}

export const MathPlaygroundLab: React.FC<MathLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [tab, setTab] = useState<'vectors' | 'matrix' | 'calculus' | 'entropy'>('vectors');

  // Vector Dot Product state
  const [wx, setWx] = useState(2.0);
  const [wy, setWy] = useState(1.0);
  const [xx, setXx] = useState(1.5);
  const [xy, setXy] = useState(2.0);

  // Matrix 2x2 Transform state
  const [m00, setM00] = useState(1.2);
  const [m01, setM01] = useState(0.5);
  const [m10, setM10] = useState(-0.3);
  const [m11, setM11] = useState(1.0);

  // Calculus Tangent Explorer state
  const [xVal, setXVal] = useState(-1.2);
  const [fnChoice, setFnChoice] = useState<'quad' | 'cubic' | 'wave'>('quad');

  // Probability & Cross-Entropy state
  const [pTrue0, setPTrue0] = useState(0.8);
  const [qPred0, setQPred0] = useState(0.6);

  const [tabsVisited, setTabsVisited] = useState<string[]>(['vectors']);
  const validatedRef = useRef(false);

  const switchTab = (next: 'vectors' | 'matrix' | 'calculus' | 'entropy') => {
    setTab(next);
    setTabsVisited((prev) => (prev.includes(next) ? prev : [...prev, next]));
  };

  useEffect(() => {
    if (tabsVisited.length >= 2 && !validatedRef.current) {
      validatedRef.current = true;
      onValidationPass?.();
    }
  }, [tabsVisited.length, onValidationPass]);

  const wVec = { x: wx, y: wy };
  const xVec = { x: xx, y: xy };
  const dot = dotProduct2D(wVec, xVec);
  const cosSim = cosineSimilarity2D(wVec, xVec);
  const angleDeg = vectorAngleDegrees2D(wVec, xVec);
  const projXonW = vectorProjection2D(xVec, wVec);
  const normW = vectorNorm2D(wVec);
  const normX = vectorNorm2D(xVec);

  const matrix: [[number, number], [number, number]] = [
    [m00, m01],
    [m10, m11],
  ];
  const matrixAnalysis = matrixEigenvalues2x2(matrix);
  const det = matrixAnalysis.det;

  const evalFn = (x: number) => {
    if (fnChoice === 'quad') return 0.5 * (x - 0.5) * (x - 0.5) + 0.3;
    if (fnChoice === 'cubic') return 0.25 * x * x * x - 0.6 * x + 1.0;
    return Math.sin(2 * x) + 0.2 * x * x + 1.2;
  };
  const derivFn = (x: number) => {
    if (fnChoice === 'quad') return x - 0.5;
    if (fnChoice === 'cubic') return 0.75 * x * x - 0.6;
    return 2 * Math.cos(2 * x) + 0.4 * x;
  };
  const yAtX = evalFn(xVal);
  const slopeAtX = derivFn(xVal);
  const numSlopeAtX = finiteDifferenceDerivative(evalFn, xVal);
  const nextGradStepX = Math.max(-2.4, Math.min(2.4, xVal - 0.2 * slopeAtX));

  const pDist = [pTrue0, 1 - pTrue0];
  const qDist = [qPred0, 1 - qPred0];
  const hTrue = shannonEntropy(pDist);
  const hCross = crossEntropyBits(pDist, qDist);
  const kl = klDivergenceBits(pDist, qDist);

  useEffect(() => {
    onSnapshotChange({
      labId: 'math-lab',
      title: 'Mathematical Foundations Laboratory',
      selectedComponent: tab,
      summaryMetrics:
        tab === 'vectors'
          ? {
              'w·x': dot.toFixed(3),
              'cos(θ)': cosSim.toFixed(3),
              'Angle θ': `${angleDeg.toFixed(1)}°`,
            }
          : tab === 'matrix'
            ? {
                Determinant: det.toFixed(3),
                Trace: matrixAnalysis.trace.toFixed(2),
                Singular: matrixAnalysis.singular ? 'YES (Collapsed)' : 'NO',
              }
            : tab === 'calculus'
              ? {
                  x: xVal.toFixed(2),
                  'f(x)': yAtX.toFixed(3),
                  "f'(x)": slopeAtX.toFixed(3),
                }
              : {
                  'H(p)': `${hTrue.toFixed(3)} bits`,
                  'H(p,q)': `${hCross.toFixed(3)} bits`,
                  KL: `${kl.toFixed(3)} bits`,
                },
    });
  }, [
    tab,
    dot,
    cosSim,
    angleDeg,
    det,
    matrixAnalysis.trace,
    matrixAnalysis.singular,
    xVal,
    yAtX,
    slopeAtX,
    hTrue,
    hCross,
    kl,
    onSnapshotChange,
  ]);

  const toSvg = (vx: number, vy: number) => [150 + vx * 42, 150 - vy * 42];

  return (
    <LabShell
      title="Level 1 · Interactive Mathematical Laboratory"
      subtitle="Manipulate vectors, 2×2 matrices, derivatives, and probability distributions"
      selectedComponent={tab}
      banner={
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'vectors' as const, label: 'Vectors & Projection' },
            { id: 'matrix' as const, label: 'Matrix Transform' },
            { id: 'calculus' as const, label: 'Derivative & Slope' },
            { id: 'entropy' as const, label: 'Entropy & Cross-Entropy' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'btn-pop'
                  : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      }
      visualView={
        <div className="flex flex-col items-center space-y-4">
          {tab === 'vectors' && (
            <>
              <svg
                viewBox="0 0 300 300"
                className="w-full max-w-[330px] rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                {[-3, -2, -1, 0, 1, 2, 3].map((g) => (
                  <g key={g}>
                    <line
                      x1={150 + g * 42}
                      y1={0}
                      x2={150 + g * 42}
                      y2={300}
                      stroke="var(--line-strong)"
                      strokeOpacity={g === 0 ? 0.9 : 0.4}
                      strokeWidth={g === 0 ? 1.4 : 0.7}
                    />
                    <line
                      x1={0}
                      y1={150 - g * 42}
                      x2={300}
                      y2={150 - g * 42}
                      stroke="var(--line-strong)"
                      strokeOpacity={g === 0 ? 0.9 : 0.4}
                      strokeWidth={g === 0 ? 1.4 : 0.7}
                    />
                  </g>
                ))}
                {/* Unit circle guide */}
                <circle
                  cx={150}
                  cy={150}
                  r={42}
                  fill="none"
                  stroke="var(--muted-2)"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                {(() => {
                  const [wxS, wyS] = toSvg(wx, wy);
                  const [xxS, xyS] = toSvg(xx, xy);
                  const [pxS, pyS] = toSvg(projXonW.x, projXonW.y);
                  return (
                    <>
                      {/* Orthogonal projection drop line */}
                      <line
                        x1={xxS}
                        y1={xyS}
                        x2={pxS}
                        y2={pyS}
                        stroke="var(--amber)"
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                      />
                      <line
                        x1={150}
                        y1={150}
                        x2={pxS}
                        y2={pyS}
                        stroke="var(--amber)"
                        strokeWidth={2.5}
                      />
                      <circle cx={pxS} cy={pyS} r={3.5} fill="var(--amber)" />

                      <line x1={150} y1={150} x2={wxS} y2={wyS} stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" />
                      <circle cx={wxS} cy={wyS} r={4.8} fill="var(--accent)" />
                      <text x={wxS + 6} y={wyS - 6} style={{ fill: 'var(--accent)' }} className="text-[11px] font-mono font-bold">
                        w ({wx.toFixed(1)}, {wy.toFixed(1)})
                      </text>

                      <line x1={150} y1={150} x2={xxS} y2={xyS} stroke="var(--emerald)" strokeWidth={3} strokeLinecap="round" />
                      <circle cx={xxS} cy={xyS} r={4.8} fill="var(--emerald)" />
                      <text x={xxS + 6} y={xyS + 14} style={{ fill: 'var(--emerald)' }} className="text-[11px] font-mono font-bold">
                        x ({xx.toFixed(1)}, {xy.toFixed(1)})
                      </text>
                    </>
                  );
                })()}
              </svg>
              <div className="grid grid-cols-3 gap-3 w-full max-w-[360px] text-center">
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">Dot w·x</div>
                  <div className="font-mono text-sm font-bold text-[var(--ink)] tabular-nums">{dot.toFixed(2)}</div>
                </div>
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">cos(θ)</div>
                  <div className="font-mono text-sm font-bold text-[var(--teal)] tabular-nums">{cosSim.toFixed(3)}</div>
                </div>
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">Angle θ</div>
                  <div className="font-mono text-sm font-bold text-[var(--amber)] tabular-nums">{angleDeg.toFixed(1)}°</div>
                </div>
              </div>
            </>
          )}

          {tab === 'matrix' && (
            <>
              <svg
                viewBox="0 0 300 300"
                className="w-full max-w-[330px] rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                {/* Transformed grid lines */}
                {[-2, -1, 0, 1, 2].map((g) => {
                  const p1 = transformPoint2x2(matrix, { x: g, y: -2.5 });
                  const p2 = transformPoint2x2(matrix, { x: g, y: 2.5 });
                  const q1 = transformPoint2x2(matrix, { x: -2.5, y: g });
                  const q2 = transformPoint2x2(matrix, { x: 2.5, y: g });
                  const [x1, y1] = toSvg(p1.x, p1.y);
                  const [x2, y2] = toSvg(p2.x, p2.y);
                  const [u1, v1] = toSvg(q1.x, q1.y);
                  const [u2, v2] = toSvg(q2.x, q2.y);
                  return (
                    <g key={g}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={g === 0 ? 'var(--accent)' : 'var(--muted-2)'}
                        strokeWidth={g === 0 ? 1.8 : 0.8}
                        strokeOpacity={0.65}
                      />
                      <line
                        x1={u1}
                        y1={v1}
                        x2={u2}
                        y2={v2}
                        stroke={g === 0 ? 'var(--emerald)' : 'var(--muted-2)'}
                        strokeWidth={g === 0 ? 1.8 : 0.8}
                        strokeOpacity={0.65}
                      />
                    </g>
                  );
                })}
                {/* Unit square warped */}
                {(() => {
                  const pts = [
                    transformPoint2x2(matrix, { x: 0, y: 0 }),
                    transformPoint2x2(matrix, { x: 1, y: 0 }),
                    transformPoint2x2(matrix, { x: 1, y: 1 }),
                    transformPoint2x2(matrix, { x: 0, y: 1 }),
                  ].map((p) => toSvg(p.x, p.y).join(','));
                  const iHat = transformPoint2x2(matrix, { x: 1, y: 0 });
                  const jHat = transformPoint2x2(matrix, { x: 0, y: 1 });
                  const [ix, iy] = toSvg(iHat.x, iHat.y);
                  const [jx, jy] = toSvg(jHat.x, jHat.y);
                  return (
                    <>
                      <polygon
                        points={pts.join(' ')}
                        fill={matrixAnalysis.singular ? 'var(--amber-soft)' : 'var(--accent-soft)'}
                        stroke={matrixAnalysis.singular ? 'var(--amber)' : 'var(--accent)'}
                        strokeWidth={2}
                      />
                      <line x1={150} y1={150} x2={ix} y2={iy} stroke="var(--emerald)" strokeWidth={2.5} />
                      <circle cx={ix} cy={iy} r={4} fill="var(--emerald)" />
                      <line x1={150} y1={150} x2={jx} y2={jy} stroke="var(--amber)" strokeWidth={2.5} />
                      <circle cx={jx} cy={jy} r={4} fill="var(--amber)" />
                    </>
                  );
                })()}
              </svg>
              <div className="grid grid-cols-3 gap-3 w-full max-w-[360px] text-center">
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">det(W)</div>
                  <div
                    className={`font-mono text-sm font-bold tabular-nums ${
                      matrixAnalysis.singular ? 'text-[var(--amber)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {det.toFixed(3)}
                  </div>
                </div>
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">Trace(W)</div>
                  <div className="font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
                    {matrixAnalysis.trace.toFixed(2)}
                  </div>
                </div>
                <div className="studio-card-inset p-2.5">
                  <div className="text-[11px] text-[var(--muted)]">Eigenvalues</div>
                  <div className="font-mono text-xs font-bold text-[var(--teal)] tabular-nums">
                    {matrixAnalysis.realEigenvalues
                      ? `${matrixAnalysis.realEigenvalues[0].toFixed(2)}, ${matrixAnalysis.realEigenvalues[1].toFixed(2)}`
                      : 'Complex'}
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'calculus' && (
            <>
              <svg
                viewBox="0 0 340 240"
                className="w-full max-w-[380px] rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                <line x1={20} y1={180} x2={320} y2={180} stroke="var(--muted)" strokeWidth={1} />
                <line x1={170} y1={15} x2={170} y2={220} stroke="var(--muted)" strokeWidth={1} />
                {(() => {
                  const mapX = (x: number) => 170 + x * 45;
                  const mapY = (y: number) => 180 - y * 40;
                  const pathPts: string[] = [];
                  for (let x = -3; x <= 3; x += 0.1) {
                    pathPts.push(`${x === -3 ? 'M' : 'L'} ${mapX(x).toFixed(1)} ${mapY(evalFn(x)).toFixed(1)}`);
                  }
                  const px = mapX(xVal);
                  const py = mapY(yAtX);
                  const t1x = xVal - 0.9;
                  const t2x = xVal + 0.9;
                  const t1y = yAtX + slopeAtX * (t1x - xVal);
                  const t2y = yAtX + slopeAtX * (t2x - xVal);
                  const nextPx = mapX(nextGradStepX);
                  const nextPy = mapY(evalFn(nextGradStepX));

                  return (
                    <>
                      <path d={pathPts.join(' ')} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
                      <line
                        x1={mapX(t1x)}
                        y1={mapY(t1y)}
                        x2={mapX(t2x)}
                        y2={mapY(t2y)}
                        stroke="var(--amber)"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                      {/* Next gradient descent target marker */}
                      <circle cx={nextPx} cy={nextPy} r={4} fill="var(--emerald)" />
                      <circle cx={px} cy={py} r={5.5} fill="var(--amber)" stroke="var(--ink)" strokeWidth={1.5} />
                      <text x={px + 8} y={py - 8} style={{ fill: 'var(--amber)' }} className="text-[11px] font-mono font-bold">
                        f&apos;(x) = {slopeAtX.toFixed(2)}
                      </text>
                    </>
                  );
                })()}
              </svg>
              <button
                type="button"
                onClick={() => setXVal(Number(nextGradStepX.toFixed(2)))}
                className="btn-pop inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
              >
                Take Gradient Descent Step (η = 0.2 → x = {nextGradStepX.toFixed(2)})
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {tab === 'entropy' && (
            <div className="w-full space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="studio-card-inset p-4">
                  <div className="text-xs font-semibold text-[var(--muted)] mb-2">True Distribution p</div>
                  {[0, 1].map((idx) => (
                    <div key={idx} className="mb-2">
                      <div className="flex justify-between text-xs font-mono tabular-nums mb-1 text-[var(--ink)]">
                        <span>Class {idx}</span>
                        <span>{(pDist[idx] * 100).toFixed(0)}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
                        <div className="h-full bg-[var(--emerald)]" style={{ width: `${pDist[idx] * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="studio-card-inset p-4">
                  <div className="text-xs font-semibold text-[var(--muted)] mb-2">Model Prediction q</div>
                  {[0, 1].map((idx) => (
                    <div key={idx} className="mb-2">
                      <div className="flex justify-between text-xs font-mono tabular-nums mb-1 text-[var(--ink)]">
                        <span>Class {idx}</span>
                        <span>{(qDist[idx] * 100).toFixed(0)}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
                        <div className="h-full bg-[var(--accent)]" style={{ width: `${qDist[idx] * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="studio-card-inset p-3">
                  <div className="text-xs text-[var(--muted)]">Entropy H(p)</div>
                  <div className="text-lg font-mono font-bold tabular-nums text-[var(--ink)]">
                    {hTrue.toFixed(3)} bits
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-xs text-[var(--muted)]">Cross-Entropy H(p,q)</div>
                  <div className="text-lg font-mono font-bold tabular-nums text-[var(--accent)]">
                    {hCross.toFixed(3)} bits
                  </div>
                </div>
                <div className="studio-card-inset p-3">
                  <div className="text-xs text-[var(--muted)]">KL Penalty</div>
                  <div className="text-lg font-mono font-bold tabular-nums text-[var(--amber)]">
                    {kl.toFixed(3)} bits
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      }
      mathematicalView={
        <div className="space-y-3 font-mono text-xs sm:text-sm text-[var(--ink)]">
          {tab === 'vectors' && (
            <div className="studio-card-inset p-4 space-y-2">
              <div>w · x = ({wx.toFixed(2)})({xx.toFixed(2)}) + ({wy.toFixed(2)})({xy.toFixed(2)}) = <strong>{dot.toFixed(3)}</strong></div>
              <div>||w|| = {normW.toFixed(3)}, ||x|| = {normX.toFixed(3)}</div>
              <div>cos(θ) = (w · x) / (||w|| ||x||) = <strong>{cosSim.toFixed(3)}</strong> (θ = {angleDeg.toFixed(1)}°)</div>
              <div>proj_w(x) = ({projXonW.x.toFixed(2)}, {projXonW.y.toFixed(2)})</div>
              <div className="font-sans text-xs text-[var(--muted)] pt-1">
                Neural relevance: Every neuron computes w·x to measure how strongly input x projects onto weight template w.
              </div>
            </div>
          )}
          {tab === 'matrix' && (
            <div className="studio-card-inset p-4 space-y-2">
              <div>W = [[{m00.toFixed(2)}, {m01.toFixed(2)}], [{m10.toFixed(2)}, {m11.toFixed(2)}]]</div>
              <div>det(W) = ({m00.toFixed(2)})({m11.toFixed(2)}) - ({m01.toFixed(2)})({m10.toFixed(2)}) = <strong>{det.toFixed(3)}</strong></div>
              <div>trace(W) = {matrixAnalysis.trace.toFixed(3)} · discriminant = {matrixAnalysis.discriminant.toFixed(3)}</div>
              <div className="font-sans text-xs text-[var(--muted)] pt-1">
                {matrixAnalysis.singular
                  ? 'Warning: Determinant near 0 — the matrix collapses 2D space onto a 1D line (rank deficiency).'
                  : 'Area scaling factor |det(W)| preserves 2D dimensional information across the layer.'}
              </div>
            </div>
          )}
          {tab === 'calculus' && (
            <div className="studio-card-inset p-4 space-y-2">
              <div>x = {xVal.toFixed(2)}, f(x) = {yAtX.toFixed(4)}</div>
              <div>Analytical Derivative f&apos;(x) = <strong>{slopeAtX.toFixed(4)}</strong></div>
              <div>Central Finite-Difference Check = <strong>{numSlopeAtX.toFixed(4)}</strong> (|diff| = {Math.abs(slopeAtX - numSlopeAtX).toExponential(1)})</div>
              <div>Gradient Descent Step (η=0.2): x_new = {xVal.toFixed(2)} - 0.2({slopeAtX.toFixed(3)}) = <strong>{nextGradStepX.toFixed(3)}</strong></div>
            </div>
          )}
          {tab === 'entropy' && (
            <div className="studio-card-inset p-4 space-y-2">
              <div>H(p) = -Σ pᵢ log₂(pᵢ) = {hTrue.toFixed(4)} bits</div>
              <div>H(p, q) = -Σ pᵢ log₂(qᵢ) = {hCross.toFixed(4)} bits</div>
              <div>KL(p || q) = H(p, q) - H(p) = {kl.toFixed(4)} bits</div>
            </div>
          )}
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink)]">
          <div className="text-[var(--muted)]">6-Step Computational Breakdown</div>
          <div>1. Input: {tab === 'vectors' ? `w=[${wx},${wy}], x=[${xx},${xy}]` : tab === 'matrix' ? `W(2×2), unit_grid` : tab === 'calculus' ? `x=${xVal.toFixed(2)}` : `p=[${pTrue0.toFixed(2)},${(1 - pTrue0).toFixed(2)}], q=[${qPred0.toFixed(2)},${(1 - qPred0).toFixed(2)}]`}</div>
          <div>2. Operation: {tab === 'vectors' ? 'Inner dot product & projection' : tab === 'matrix' ? 'Linear map W·v' : tab === 'calculus' ? 'Tangent & finite-diff slope' : 'Cross-entropy divergence'}</div>
          <div>3. Output: {tab === 'vectors' ? `${dot.toFixed(4)} (θ=${angleDeg.toFixed(1)}°)` : tab === 'matrix' ? `area_scale=${Math.abs(det).toFixed(3)}` : tab === 'calculus' ? `slope=${slopeAtX.toFixed(3)}` : `${hCross.toFixed(3)} bits`}</div>
          <div className="font-sans text-[var(--ink-2)] pt-1">
            Neural Network Role: {tab === 'vectors' ? 'Neuron similarity scoring' : tab === 'matrix' ? 'Dense layer spatial warping' : tab === 'calculus' ? 'Backprop local slope' : 'Classification loss objective'}.
          </div>
        </div>
      }
      controls={
        <div className="space-y-4">
          {tab === 'vectors' && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => { setWx(2); setWy(1); setXx(2); setXy(1); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  Aligned
                </button>
                <button
                  type="button"
                  onClick={() => { setWx(2); setWy(0); setXx(0); setXy(2); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  90° Orthog
                </button>
                <button
                  type="button"
                  onClick={() => { setWx(2); setWy(1); setXx(-2); setXy(-1); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  180° Oppose
                </button>
              </div>
              <SliderRow label="Weight w₁" value={wx} min={-2.5} max={2.5} step={0.1} onChange={setWx} />
              <SliderRow label="Weight w₂" value={wy} min={-2.5} max={2.5} step={0.1} onChange={setWy} />
              <SliderRow label="Input x₁" value={xx} min={-2.5} max={2.5} step={0.1} onChange={setXx} />
              <SliderRow label="Input x₂" value={xy} min={-2.5} max={2.5} step={0.1} onChange={setXy} />
            </>
          )}
          {tab === 'matrix' && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => { setM00(0.87); setM01(-0.5); setM10(0.5); setM11(0.87); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  Rotate 30°
                </button>
                <button
                  type="button"
                  onClick={() => { setM00(1); setM01(0.8); setM10(0); setM11(1); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  Shear
                </button>
                <button
                  type="button"
                  onClick={() => { setM00(1.2); setM01(0.6); setM10(0.8); setM11(0.4); }}
                  className="btn-studio py-1 text-[11px] font-medium"
                >
                  det=0 Rank-1
                </button>
              </div>
              <SliderRow label="W[0,0]" value={m00} min={-2} max={2} step={0.1} onChange={setM00} />
              <SliderRow label="W[0,1]" value={m01} min={-2} max={2} step={0.1} onChange={setM01} />
              <SliderRow label="W[1,0]" value={m10} min={-2} max={2} step={0.1} onChange={setM10} />
              <SliderRow label="W[1,1]" value={m11} min={-2} max={2} step={0.1} onChange={setM11} />
            </>
          )}
          {tab === 'calculus' && (
            <>
              <div className="flex gap-1.5">
                {(['quad', 'cubic', 'wave'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFnChoice(f)}
                    className={`flex-1 py-1.5 text-xs font-semibold ${
                      fnChoice === f ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
                    }`}
                  >
                    {f === 'quad' ? 'Quadratic' : f === 'cubic' ? 'Cubic' : 'Non-Convex'}
                  </button>
                ))}
              </div>
              <SliderRow label="Point x" value={xVal} min={-2.4} max={2.4} step={0.05} onChange={setXVal} />
            </>
          )}
          {tab === 'entropy' && (
            <>
              <SliderRow label="True P(Class 0)" value={pTrue0} min={0.05} max={0.95} step={0.05} onChange={setPTrue0} />
              <SliderRow label="Predicted Q(Class 0)" value={qPred0} min={0.05} max={0.95} step={0.05} onChange={setQPred0} />
              <button
                type="button"
                onClick={() => setQPred0(pTrue0)}
                className="btn-studio w-full py-1.5 text-xs font-semibold"
              >
                Match q = p (Zero KL Penalty)
              </button>
            </>
          )}
          <div className="text-xs text-[var(--muted)] pt-2 border-t border-[var(--line)]">
            Explored tabs: {tabsVisited.length}/4
          </div>
        </div>
      }
    />
  );
};

export const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1">
      <span className="text-[var(--ink-2)] font-medium">{label}</span>
      <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
        {value.toFixed(step < 0.05 ? 3 : step < 0.5 ? 2 : 1)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) {
          onChange(Number(parsed.toFixed(4)));
        }
      }}
      className="w-full accent-[var(--teal)] cursor-pointer"
    />
  </div>
);
