import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  Sankey,
  Tooltip,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import type { NodeProps, LinkProps } from 'recharts/types/chart/Sankey';
import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState, LabId } from '../types/academy';
import { ArrowRight, CheckCircle2, Circle, Layers, FlaskConical, Compass } from 'lucide-react';

interface ConceptRelationshipMapProps {
  progress: AcademyProgressState;
  onStartLesson: (lessonId: string) => void;
  onOpenLab: (labId: LabId) => void;
}

type PillarId = 'all' | 'foundations' | 'computation' | 'optimization' | 'architectures' | 'engineering';
type ChartView = 'sankey' | 'radar' | 'levels';

interface PillarSpec {
  id: Exclude<PillarId, 'all'>;
  label: string;
  levels: number[];
  color: string;
  summary: string;
}

const PILLARS: PillarSpec[] = [
  {
    id: 'foundations',
    label: 'Foundations & Math',
    levels: [0, 1],
    color: '#0284c7',
    summary: 'Problem framing, vectors, matrices, calculus derivatives, and cross-entropy.',
  },
  {
    id: 'computation',
    label: 'Neural Computation',
    levels: [2, 3, 4, 5],
    color: '#0d9488',
    summary: 'Artificial neurons, MLP topology, activation derivatives, and forward tensor passes.',
  },
  {
    id: 'optimization',
    label: 'Learning & Failure Analysis',
    levels: [6, 7, 8, 9, 10],
    color: '#d97706',
    summary: 'Loss objectives, chain-rule backprop, adaptive optimizers, and failure cures.',
  },
  {
    id: 'architectures',
    label: 'Specialized Architectures',
    levels: [11],
    color: '#4f46e5',
    summary: 'Spatial convolutions (CNNs), temporal recurrences (RNNs), and self-attention (Transformers).',
  },
  {
    id: 'engineering',
    label: 'Systems, MLOps & Research',
    levels: [12, 13, 14, 15],
    color: '#059669',
    summary: 'Scratch vs PyTorch code, quantization/LoRA budgets, drift gates, and ablation studies.',
  },
];

const LAB_CATALOG: Record<LabId, { label: string; domain: string; summary: string }> = {
  ecosystem: {
    label: 'AI Ecosystem Lab',
    domain: 'Paradigm Fit',
    summary: 'Evaluates when rules, classical ML, or deep neural networks fit a real problem.',
  },
  'math-lab': {
    label: 'Math Playground',
    domain: 'Linear Algebra & Calc',
    summary: 'Manipulates 2D vectors, 2×2 matrix transforms, tangent derivatives, and cross-entropy.',
  },
  neuron: {
    label: 'Artificial Neuron Lab',
    domain: 'Atomic Unit',
    summary: 'Traces x → w·x + b → f(z) alongside a live 2D linear decision boundary.',
  },
  'network-builder': {
    label: 'Visual MLP Builder',
    domain: 'Multi-Layer Topology',
    summary: 'Constructs hidden layers, counts parameters, and trains live on XOR/Circle/Spiral.',
  },
  activations: {
    label: 'Activation Lab',
    domain: 'Gradient Survival',
    summary: 'Plots f(z), f\'(z), saturation zones, and multi-layer gradient attenuation.',
  },
  'forward-prop': {
    label: 'Forward Stepper',
    domain: 'Tensor Flow',
    summary: 'Steps through Z[l] = W[l]A[l-1] + b[l] matrix multiplication one layer at a time.',
  },
  'loss-lab': {
    label: 'Loss Surface Lab',
    domain: 'Error Objectives',
    summary: 'Compares MSE, MAE, BCE, and Huber penalties and analytical gradients.',
  },
  backprop: {
    label: 'Backprop Engine',
    domain: 'Chain Rule',
    summary: 'Traces backward derivatives and verifies against finite-difference numerical checks.',
  },
  optimizers: {
    label: 'Optimizer Playground',
    domain: '2D Landscapes',
    summary: 'Compares SGD, Momentum, Nesterov, AdaGrad, RMSProp, Adam, and AdamW trajectories.',
  },
  'training-failure': {
    label: 'Training & Failure Lab',
    domain: 'Diagnostics',
    summary: 'Injects exploding LR, vanishing sigmoid, and overfitting to practice remedies.',
  },
  'cnn-lab': {
    label: 'CNN Convolution Lab',
    domain: 'Spatial Kernels',
    summary: 'Applies 3×3 kernels with stride/padding and inspects clickable receptive fields.',
  },
  'rnn-lab': {
    label: 'RNN & BPTT Lab',
    domain: 'Sequence Memory',
    summary: 'Unrolls recurrent hidden states across time and measures BPTT gradient decay.',
  },
  'lstm-lab': {
    label: 'LSTM Cell Gating Lab',
    domain: 'Gated Memory',
    summary: 'Visualizes Forget, Input, and Output gates with additive cell state memory highways.',
  },
  'transformer-lab': {
    label: 'Transformer Attention Lab',
    domain: 'Self-Attention',
    summary: 'Visualizes Q/K/V projections, scaled dot-product matrices, and causal masking.',
  },
  'python-lab': {
    label: 'Python Scratch vs PyTorch',
    domain: 'Implementation',
    summary: 'Compares raw NumPy matrix math against PyTorch modules with numerical assertions.',
  },
  'systems-mlops': {
    label: 'Systems & MLOps Lab',
    domain: 'Production SLA',
    summary: 'Profiles VRAM/FLOPs/quantization/LoRA under 20ms SLAs and monitors PSI drift.',
  },
  'hardware-lab': {
    label: 'Hardware & Performance Lab',
    domain: 'GPU Roofline & VRAM',
    summary: 'Explores GPU memory bandwidth, FLOP arithmetic intensity, batching latency, and quantization.',
  },
  'research-lab': {
    label: 'Research Ablation Lab',
    domain: 'Scientific Method',
    summary: 'Executes controlled baseline vs. variant training comparisons under matched seeds.',
  },
  'debugger-arch-lab': {
    label: 'Execution Debugger & Arch Editor',
    domain: 'Transparency & Export',
    summary: 'Sets op/NaN/gradient breakpoints, steps tensors operation-by-operation, and exports PyTorch modules.',
  },
  'advanced-arch-lab': {
    label: 'Advanced Architectures Lab',
    domain: 'GRU · GNN · Generative',
    summary: 'Simulates GRU gating, GCN message passing, VAE ELBO, GAN min-max, DDPM noise schedules, and SimCLR.',
  },
  'interpretability-lab': {
    label: 'Interpretability & Robustness Lab',
    domain: 'Saliency & Defense',
    summary: 'Audits input-gradient saliency, FGSM adversarial defense, hidden neuron health, and poisoning recovery.',
  },
  'data-engineering-lab': {
    label: 'Data Engineering & Lineage Lab',
    domain: 'Ingestion & Features',
    summary: 'Enforces CSV schema/null/outlier gates, compares raw vs radial feature engineering, and audits data lineage.',
  },
  'simulation-engine': {
    label: 'Simulation Engine Workbench',
    domain: 'Forward · Backprop · Optimizers',
    summary: 'Deterministic IEEE-754 float64 simulation engine with step playback, finite-difference grad check, snapshot replay, and Python parity verification.',
  },
};

// Cross-links from lessons to multiple laboratories to reflect how concepts connect in practice
const LESSON_TO_LABS: Record<string, { labId: LabId; weight: number }[]> = {
  'l0-foundations': [{ labId: 'ecosystem', weight: 2 }],
  'l1-linalg-calc': [
    { labId: 'math-lab', weight: 2 },
    { labId: 'neuron', weight: 1 },
  ],
  'l2-neuron': [
    { labId: 'neuron', weight: 2 },
    { labId: 'network-builder', weight: 1 },
  ],
  'l3-mlp-arch': [
    { labId: 'network-builder', weight: 2 },
    { labId: 'debugger-arch-lab', weight: 1 },
    { labId: 'forward-prop', weight: 1 },
  ],
  'l4-activations': [
    { labId: 'activations', weight: 2 },
    { labId: 'training-failure', weight: 1 },
  ],
  'l5-forward': [
    { labId: 'forward-prop', weight: 2 },
    { labId: 'backprop', weight: 1 },
  ],
  'l6-losses': [
    { labId: 'loss-lab', weight: 2 },
    { labId: 'backprop', weight: 1 },
  ],
  'l7-backprop': [
    { labId: 'backprop', weight: 2 },
    { labId: 'debugger-arch-lab', weight: 1 },
    { labId: 'optimizers', weight: 1 },
  ],
  'l8-optimizers': [
    { labId: 'optimizers', weight: 2 },
    { labId: 'training-failure', weight: 1 },
  ],
  'l9-training': [
    { labId: 'training-failure', weight: 2 },
    { labId: 'data-engineering-lab', weight: 1 },
  ],
  'l10-failures': [
    { labId: 'training-failure', weight: 2 },
    { labId: 'interpretability-lab', weight: 1 },
    { labId: 'research-lab', weight: 1 },
  ],
  'l11-cnn': [{ labId: 'cnn-lab', weight: 2 }],
  'l11-rnn-transformer': [
    { labId: 'rnn-lab', weight: 1.5 },
    { labId: 'lstm-lab', weight: 1.5 },
    { labId: 'transformer-lab', weight: 2 },
    { labId: 'advanced-arch-lab', weight: 1.5 },
  ],
  'l12-python': [{ labId: 'python-lab', weight: 2 }],
  'l13-systems': [
    { labId: 'systems-mlops', weight: 2 },
    { labId: 'hardware-lab', weight: 1.5 },
  ],
  'l14-mlops': [
    { labId: 'systems-mlops', weight: 2 },
    { labId: 'data-engineering-lab', weight: 1 },
  ],
  'l15-research': [
    { labId: 'research-lab', weight: 2 },
    { labId: 'interpretability-lab', weight: 1 },
  ],
};

interface MapNodeDatum {
  name: string;
  shortLabel: string;
  tier: 'pillar' | 'lesson' | 'lab';
  refId: string;
  pillarId: Exclude<PillarId, 'all'>;
  status: 'mastered' | 'in-progress' | 'not-started' | 'pillar' | 'lab';
  color: string;
  description: string;
  levelNumber?: number;
}

export const ConceptRelationshipMap: React.FC<ConceptRelationshipMapProps> = ({
  progress,
  onStartLesson,
  onOpenLab,
}) => {
  const [selectedPillar, setSelectedPillar] = useState<PillarId>('all');
  const [chartView, setChartView] = useState<ChartView>('sankey');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('l7-backprop');

  // Build Recharts Sankey graph dynamically from curriculum + live learner mastery
  const sankeyData = useMemo(() => {
    const activePillars =
      selectedPillar === 'all'
        ? PILLARS
        : PILLARS.filter((p) => p.id === selectedPillar);

    const nodes: MapNodeDatum[] = [];
    const nodeIndex = new Map<string, number>();

    const addNode = (key: string, datum: MapNodeDatum): number => {
      const existing = nodeIndex.get(key);
      if (existing !== undefined) return existing;
      const idx = nodes.length;
      nodes.push(datum);
      nodeIndex.set(key, idx);
      return idx;
    };

    const links: { source: number; target: number; value: number; linkColor: string }[] = [];

    for (const pillar of activePillars) {
      const pIdx = addNode(`pillar:${pillar.id}`, {
        name: pillar.label,
        shortLabel: pillar.label,
        tier: 'pillar',
        refId: pillar.id,
        pillarId: pillar.id,
        status: 'pillar',
        color: pillar.color,
        description: pillar.summary,
      });

      const pillarLessons = ALL_LESSONS.filter((l) => pillar.levels.includes(l.levelNumber));

      for (const lesson of pillarLessons) {
        const lp = progress.lessons[lesson.id];
        const status: MapNodeDatum['status'] = lp?.mastered
          ? 'mastered'
          : lp?.viewed || lp?.practicalPassed || lp?.quizScore !== null
            ? 'in-progress'
            : 'not-started';

        const lessonColor =
          status === 'mastered'
            ? '#059669'
            : status === 'in-progress'
              ? '#0284c7'
              : '#64748b';

        const connections = LESSON_TO_LABS[lesson.id] ?? [{ labId: lesson.labId, weight: 2 }];
        const totalWeight = connections.reduce((s, c) => s + c.weight, 0);

        const lIdx = addNode(`lesson:${lesson.id}`, {
          name: lesson.title,
          shortLabel: lesson.title.replace(/^\d+\.\d+\s*/, (m) => `${m}`),
          tier: 'lesson',
          refId: lesson.id,
          pillarId: pillar.id,
          status,
          color: lessonColor,
          description: lesson.subtitle,
          levelNumber: lesson.levelNumber,
        });

        links.push({
          source: pIdx,
          target: lIdx,
          value: totalWeight,
          linkColor: pillar.color,
        });

        for (const conn of connections) {
          const labMeta = LAB_CATALOG[conn.labId];
          const labIdx = addNode(`lab:${conn.labId}`, {
            name: labMeta.label,
            shortLabel: labMeta.label,
            tier: 'lab',
            refId: conn.labId,
            pillarId: pillar.id,
            status: 'lab',
            color: '#0f766e',
            description: labMeta.summary,
          });

          links.push({
            source: lIdx,
            target: labIdx,
            value: conn.weight,
            linkColor: lessonColor,
          });
        }
      }
    }

    return { nodes, links };
  }, [selectedPillar, progress.lessons]);

  // Radar data across the 5 Deep Learning Pillars
  const radarData = useMemo(() => {
    return PILLARS.map((pillar) => {
      const lessons = ALL_LESSONS.filter((l) => pillar.levels.includes(l.levelNumber));
      const total = Math.max(1, lessons.length);
      const viewedCount = lessons.filter((l) => progress.lessons[l.id]?.viewed).length;
      const practicalCount = lessons.filter((l) => progress.lessons[l.id]?.practicalPassed).length;
      const masteredCount = lessons.filter((l) => progress.lessons[l.id]?.mastered).length;
      return {
        pillar: pillar.label.split(' & ')[0],
        fullName: pillar.label,
        Explored: Math.round((viewedCount / total) * 100),
        Practical: Math.round((practicalCount / total) * 100),
        Mastered: Math.round((masteredCount / total) * 100),
      };
    });
  }, [progress.lessons]);

  // Level-by-level bar chart data
  const levelBarData = useMemo(() => {
    return CURRICULUM_LEVELS.map((lvl) => {
      const total = lvl.lessons.length;
      const practical = lvl.lessons.filter((l) => progress.lessons[l.id]?.practicalPassed).length;
      const mastered = lvl.lessons.filter((l) => progress.lessons[l.id]?.mastered).length;
      const avgQuiz = lvl.lessons.reduce((acc, l) => acc + (progress.lessons[l.id]?.quizScore ?? 0), 0) / Math.max(1, total);
      return {
        level: `L${lvl.levelNumber}`,
        title: lvl.title.replace(/^Level \d+:\s*/, ''),
        PracticalPct: Math.round((practical / total) * 100),
        MasteryPct: Math.round((mastered / total) * 100),
        QuizAvg: Math.round(avgQuiz),
      };
    });
  }, [progress.lessons]);

  // Resolve inspected node details
  const inspectedNode = useMemo(() => {
    const found = sankeyData.nodes.find((n) => n.refId === selectedNodeId);
    if (found) return found;
    return sankeyData.nodes.find((n) => n.tier === 'lesson') ?? sankeyData.nodes[0];
  }, [sankeyData.nodes, selectedNodeId]);

  const connectedLessonsForLab = useMemo(() => {
    if (!inspectedNode || inspectedNode.tier !== 'lab') return [];
    return ALL_LESSONS.filter((l) =>
      (LESSON_TO_LABS[l.id] ?? [{ labId: l.labId }]).some((c) => c.labId === inspectedNode.refId)
    );
  }, [inspectedNode]);

  const connectedLabsForLesson = useMemo(() => {
    if (!inspectedNode || inspectedNode.tier !== 'lesson') return [];
    return (LESSON_TO_LABS[inspectedNode.refId] ?? []).map((c) => ({
      labId: c.labId,
      ...LAB_CATALOG[c.labId],
    }));
  }, [inspectedNode]);

  const customSankeyNode = (props: NodeProps) => {
    const { x = 0, y = 0, width = 12, height = 10, index, payload } = props;
    const node = (payload as unknown as MapNodeDatum) ?? sankeyData.nodes[index];
    if (!node) return <g />;

    const safeW = Number.isFinite(width) ? Math.max(8, width) : 12;
    const safeH = Number.isFinite(height) ? Math.max(6, height) : 10;
    const isSelected = inspectedNode?.refId === node.refId;
    const isRightColumn = node.tier === 'lab';
    const textX = isRightColumn ? x - 8 : x + safeW + 8;
    const textAnchor = isRightColumn ? 'end' : 'start';
    const labelText =
      node.shortLabel.length > 28 ? `${node.shortLabel.slice(0, 26)}…` : node.shortLabel;

    return (
      <g
        onClick={() => {
          setSelectedNodeId(node.refId);
        }}
        className="cursor-pointer"
      >
        <rect
          x={x}
          y={y}
          width={safeW}
          height={safeH}
          rx={3}
          fill={node.color}
          fillOpacity={isSelected ? 1 : 0.85}
          stroke={isSelected ? '#f59e0b' : 'transparent'}
          strokeWidth={isSelected ? 2 : 0}
        />
        {safeH >= 10 && (
          <text
            x={textX}
            y={y + safeH / 2 + 3.5}
            textAnchor={textAnchor}
            style={{ fill: 'var(--ink)' }}
            className="text-[11px] font-medium select-none"
          >
            {labelText}
          </text>
        )}
      </g>
    );
  };

  const customSankeyLink = (props: LinkProps) => {
    const {
      sourceX = 0,
      targetX = 0,
      sourceY = 0,
      targetY = 0,
      sourceControlX = 0,
      targetControlX = 0,
      linkWidth = 2,
      payload,
    } = props;

    const src = payload?.source as unknown as MapNodeDatum | undefined;
    const tgt = payload?.target as unknown as MapNodeDatum | undefined;
    const isHighlighted =
      inspectedNode &&
      (src?.refId === inspectedNode.refId || tgt?.refId === inspectedNode.refId);

    const strokeColor = src?.color ?? '#0284c7';
    const safeLinkWidth = Number.isFinite(linkWidth) ? Math.max(1.5, linkWidth) : 2;

    return (
      <path
        d={`
          M${sourceX},${sourceY}
          C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}
        `}
        fill="none"
        stroke={strokeColor}
        strokeWidth={safeLinkWidth}
        strokeOpacity={isHighlighted ? 0.55 : 0.22}
        className="transition-opacity duration-150"
      />
    );
  };

  const sankeyHeight = selectedPillar === 'all' ? 640 : 360;

  return (
    <section className="studio-card overflow-hidden">
      {/* Header & View Controls */}
      <div className="px-6 py-5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[var(--ink)]">
            Deep Learning Concept Architecture Map
          </h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
            Trace how foundational pillars flow into curriculum lessons and converge onto hands-on engineering laboratories.
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {[
            { id: 'sankey' as const, label: 'Concept Flow' },
            { id: 'radar' as const, label: 'Pillar Balance' },
            { id: 'levels' as const, label: 'Level Matrix' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setChartView(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                chartView === tab.id
                  ? 'btn-pop'
                  : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pillar Filter Bar & Legend */}
      <div className="px-6 py-3 border-b border-[var(--line)] bg-[var(--sheet)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedPillar('all')}
            className={`px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedPillar === 'all'
                ? 'btn-pop'
                : 'btn-studio text-[var(--ink-2)]'
            }`}
          >
            All 16 Levels
          </button>
          {PILLARS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedPillar(p.id);
                setChartView('sankey');
              }}
              className={`px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedPillar === p.id
                  ? 'btn-pop'
                  : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--muted)]">
          <span>Click any node to inspect links</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[var(--emerald)] font-medium">Emerald = Mastered</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[var(--accent)] font-medium">Azure = In Progress</span>
        </div>
      </div>

      {/* Main Split: Recharts Canvas + Selected Concept Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        <div className="xl:col-span-8 p-5 min-w-0">
          {chartView === 'sankey' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 text-xs font-semibold text-[var(--muted)] px-2">
                <span>1. Conceptual Pillar</span>
                <span className="text-center">2. Curriculum Lesson</span>
                <span className="text-right">3. Laboratory Application</span>
              </div>
              <div style={{ width: '100%', height: sankeyHeight }}>
                <ResponsiveContainer width="100%" height="100%">
                  <Sankey
                    data={sankeyData}
                    nodeWidth={14}
                    nodePadding={selectedPillar === 'all' ? 14 : 22}
                    linkCurvature={0.48}
                    margin={{ top: 12, right: 165, bottom: 12, left: 16 }}
                    node={customSankeyNode}
                    link={customSankeyLink}
                  >
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const raw = payload[0]?.payload as {
                          name?: string;
                          description?: string;
                          tier?: string;
                          source?: MapNodeDatum;
                          target?: MapNodeDatum;
                          value?: number;
                        };
                        if (!raw) return null;
                        if (raw.source && raw.target) {
                          return (
                            <div className="studio-card p-3 shadow-md text-xs space-y-1 max-w-xs">
                              <div className="font-semibold text-[var(--ink)]">
                                {raw.source.name} → {raw.target.name}
                              </div>
                              <div className="text-[var(--muted)]">
                                Concept-to-application pathway
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="studio-card p-3 shadow-md text-xs space-y-1 max-w-xs">
                            <div className="font-semibold text-[var(--ink)]">
                              {raw.name}
                            </div>
                            {raw.description && (
                              <div className="text-[var(--ink-2)] leading-relaxed">
                                {raw.description}
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                  </Sankey>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {chartView === 'radar' && (
            <div className="h-[380px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
                  <PolarGrid stroke="#8b847a" strokeOpacity={0.35} />
                  <PolarAngleAxis
                    dataKey="pillar"
                    tick={{ fill: '#8b847a', fontSize: 12 }}
                  />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, 100]}
                    tick={{ fill: '#8b847a', fontSize: 10 }}
                  />
                  <Radar
                    name="Explored %"
                    dataKey="Explored"
                    stroke="#0284c7"
                    fill="#0284c7"
                    fillOpacity={0.18}
                  />
                  <Radar
                    name="Practical Verified %"
                    dataKey="Practical"
                    stroke="#d97706"
                    fill="#d97706"
                    fillOpacity={0.22}
                  />
                  <Radar
                    name="Mastered %"
                    dataKey="Mastered"
                    stroke="#2f8a43"
                    fill="#2f8a43"
                    fillOpacity={0.32}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#211e1a',
                      borderColor: '#534b40',
                      borderRadius: '8px',
                      color: '#efe6d6',
                      fontSize: '12px',
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}

          {chartView === 'levels' && (
            <div className="h-[380px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={levelBarData} margin={{ top: 16, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#8b847a" strokeOpacity={0.25} />
                  <XAxis dataKey="level" tick={{ fill: '#8b847a', fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#8b847a', fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#211e1a',
                      borderColor: '#534b40',
                      borderRadius: '8px',
                      color: '#efe6d6',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="PracticalPct" name="Practical Lab %" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="QuizAvg" name="Quiz Score %" fill="#d97706" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="MasteryPct" name="Mastery %" fill="#2f8a43" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right Concept Connection Inspector */}
        <div className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-[var(--line)] bg-[var(--sheet)] p-5 flex flex-col justify-between space-y-5">
          {inspectedNode && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {inspectedNode.tier === 'pillar' && <Compass className="w-3.5 h-3.5 text-[var(--accent)]" />}
                  {inspectedNode.tier === 'lesson' && <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />}
                  {inspectedNode.tier === 'lab' && <FlaskConical className="w-3.5 h-3.5 text-[var(--emerald)]" />}
                  {inspectedNode.tier === 'pillar'
                    ? 'Conceptual Pillar'
                    : inspectedNode.tier === 'lesson'
                      ? `Level ${inspectedNode.levelNumber} Lesson`
                      : 'Laboratory Application'}
                </span>
                {inspectedNode.tier === 'lesson' && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    {inspectedNode.status === 'mastered' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--emerald)]" />
                        <span className="text-[var(--emerald)] font-semibold">Mastered</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-3.5 h-3.5 text-[var(--muted-2)]" />
                        <span>{inspectedNode.status === 'in-progress' ? 'In Progress' : 'Not Started'}</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              <div>
                <h3 className="font-display text-base font-bold text-[var(--ink)]">
                  {inspectedNode.name}
                </h3>
                <p className="text-xs text-[var(--ink-2)] mt-1.5 leading-relaxed">
                  {inspectedNode.description}
                </p>
              </div>

              {inspectedNode.tier === 'lesson' && (
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Connected Laboratory Applications
                  </div>
                  <div className="space-y-2">
                    {connectedLabsForLesson.map((lab) => (
                      <button
                        key={lab.labId}
                        type="button"
                        onClick={() => onOpenLab(lab.labId)}
                        className="studio-card-inset w-full text-left p-3 hover:border-[var(--ink)] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--ink)]">
                            {lab.label}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--teal)]">
                            {lab.domain}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--muted)] mt-1">
                          {lab.summary}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inspectedNode.tier === 'lab' && (
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Curriculum Lessons Applying This Lab ({connectedLessonsForLab.length})
                  </div>
                  <div className="space-y-1.5">
                    {connectedLessonsForLab.map((lesson) => {
                      const mastered = progress.lessons[lesson.id]?.mastered;
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => onStartLesson(lesson.id)}
                          className="studio-card-inset w-full text-left p-2.5 hover:border-[var(--ink)] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[var(--ink)] truncate">
                            {lesson.title}
                          </span>
                          <span className="font-mono text-[11px] shrink-0 text-[var(--muted)]">
                            {mastered ? 'Mastered' : `L${lesson.levelNumber}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {inspectedNode.tier === 'pillar' && (
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Lessons in This Pillar
                  </div>
                  <div className="space-y-1.5">
                    {ALL_LESSONS.filter((l) =>
                      (PILLARS.find((p) => p.id === inspectedNode.refId)?.levels ?? []).includes(l.levelNumber)
                    ).map((lesson) => (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => onStartLesson(lesson.id)}
                        className="studio-card-inset w-full text-left p-2.5 hover:border-[var(--ink)] flex items-center justify-between gap-2 text-xs transition-colors"
                      >
                        <span className="font-medium text-[var(--ink)] truncate">
                          {lesson.title}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Direct Action CTA */}
          {inspectedNode && (
            <div className="pt-4 border-t border-[var(--line)] flex flex-wrap gap-2">
              {inspectedNode.tier === 'lesson' && (
                <button
                  type="button"
                  onClick={() => onStartLesson(inspectedNode.refId)}
                  className="btn-pop flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs"
                >
                  Open Lesson
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {inspectedNode.tier === 'lab' && (
                <button
                  type="button"
                  onClick={() => onOpenLab(inspectedNode.refId as LabId)}
                  className="btn-pop flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs"
                >
                  Launch Laboratory
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {inspectedNode.tier === 'pillar' && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPillar(
                      selectedPillar === inspectedNode.pillarId ? 'all' : inspectedNode.pillarId
                    )
                  }
                  className="btn-pop flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs"
                >
                  {selectedPillar === inspectedNode.pillarId ? 'Show All 16 Levels' : 'Focus This Pillar'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
