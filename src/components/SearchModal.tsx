import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_LESSONS, CURRICULUM_LEVELS } from '../data/curriculum';
import { ENGINEERING_CHALLENGES } from '../data/challenges';
import { GLOSSARY_TERMS } from '../engine/glossary';
import { LabId } from '../types/academy';
import { Search, BookOpen, FlaskConical, Target, CornerDownLeft, X, HelpCircle } from 'lucide-react';

interface SearchResult {
  id: string;
  kind: 'lesson' | 'lab' | 'challenge' | 'workspace' | 'glossary';
  title: string;
  subtitle: string;
  meta: string;
  lessonId?: string;
  labId?: LabId;
}

const LAB_DIRECTORY: { id: LabId; title: string; subtitle: string }[] = [
  { id: 'ecosystem', title: 'AI Ecosystem Lab', subtitle: 'Compare rules, classical ML, neural nets, and deep learning fit' },
  { id: 'math-lab', title: 'Math Playground', subtitle: '2D vectors, dot products, 2×2 matrix transforms, derivatives, entropy' },
  { id: 'neuron', title: 'Artificial Neuron Lab', subtitle: 'Manipulate weights, bias, inputs, and inspect decision hyperplanes' },
  { id: 'network-builder', title: 'Visual MLP Builder', subtitle: 'Construct hidden layers, inspect parameters, and train XOR/Circle/Spiral' },
  { id: 'activations', title: 'Activation Lab', subtitle: 'Compare ReLU, GELU, Tanh, Sigmoid derivatives and dead/saturation zones' },
  { id: 'forward-prop', title: 'Forward Pass Stepper', subtitle: 'Trace layer-by-layer Z[l] = W[l]A[l-1] + b[l] matrix operations' },
  { id: 'loss-lab', title: 'Loss Surface Lab', subtitle: 'Inspect MSE, MAE, BCE, Huber, and analytical gradients' },
  { id: 'backprop', title: 'Backpropagation Engine', subtitle: 'Trace chain-rule backward gradients and verify via finite differences' },
  { id: 'optimizers', title: 'Optimizer Playground', subtitle: 'Compare SGD, Momentum, Nesterov, AdaGrad, RMSProp, Adam, AdamW on 2D surfaces' },
  { id: 'training-failure', title: 'Training & Failure Lab', subtitle: 'Inject exploding LR, vanishing sigmoid, overfitting & 10 failure diagnostics' },
  { id: 'debugger-arch-lab', title: 'Execution Debugger & Arch Editor', subtitle: 'Set breakpoints, inspect ops step-by-step, validate shapes, export PyTorch' },
  { id: 'cnn-lab', title: 'CNN Convolution Lab', subtitle: 'Apply 3×3 spatial kernels with stride/padding and inspect receptive fields' },
  { id: 'rnn-lab', title: 'RNN & BPTT Lab', subtitle: 'Unroll hidden states across sequence steps and observe gradient decay' },
  { id: 'lstm-lab', title: 'LSTM Cell Gating Lab', subtitle: 'Inspect Forget, Input, and Output gates along the additive cell state highway' },
  { id: 'transformer-lab', title: 'Transformer Attention Lab', subtitle: 'Inspect Q/K/V projections, scaled dot-product matrices, and causal masking' },
  { id: 'advanced-arch-lab', title: 'GRU · GNN · VAE · GAN · Diffusion', subtitle: 'Explore specialized sequence, graph, variational, adversarial & contrastive models' },
  { id: 'python-lab', title: 'Python Scratch vs PyTorch', subtitle: 'Compare raw NumPy matrix math against PyTorch & run real Python worker training' },
  { id: 'data-engineering-lab', title: 'Data Engineering & Lineage Lab', subtitle: 'CSV schema validation, train-only normalization, radial feature lift & data lineage' },
  { id: 'systems-mlops', title: 'Systems & MLOps Lab', subtitle: 'Profile quantization, pruning, LoRA VRAM budgets, and PSI drift rollback' },
  { id: 'hardware-lab', title: 'Hardware & Performance Lab', subtitle: 'Analyze GPU roofline arithmetic intensity, VRAM, batching, and throughput' },
  { id: 'interpretability-lab', title: 'Interpretability & Defense Lab', subtitle: 'Inspect input saliency, FGSM adversarial robustness, dead neurons, poisoning & extraction' },
  { id: 'research-lab', title: 'Research Ablation Lab', subtitle: 'Run hypothesis-driven baseline vs. variant ablations with matched seeds' },
  { id: 'simulation-engine', title: 'Simulation Engine Workbench', subtitle: 'Modular forward/backprop stepper, finite-difference gradient check, snapshot replay, Python parity' },
];

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectLesson: (lessonId: string) => void;
  onSelectLab: (labId: LabId) => void;
  onOpenChallenges: () => void;
  onOpenWorkspace?: () => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  onClose,
  onSelectLesson,
  onSelectLab,
  onOpenChallenges,
  onOpenWorkspace,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const catalog = useMemo<SearchResult[]>(() => {
    const items: SearchResult[] = [];
    for (const lesson of ALL_LESSONS) {
      const lvl = CURRICULUM_LEVELS.find((l) => l.levelNumber === lesson.levelNumber);
      items.push({
        id: `lesson-${lesson.id}`,
        kind: 'lesson',
        title: lesson.title,
        subtitle: `${lesson.equation} · ${lesson.subtitle}`,
        meta: lvl ? `Level ${lvl.levelNumber}` : 'Lesson',
        lessonId: lesson.id,
      });
    }
    for (const lab of LAB_DIRECTORY) {
      items.push({
        id: `lab-${lab.id}`,
        kind: 'lab',
        title: lab.title,
        subtitle: lab.subtitle,
        meta: 'Laboratory',
        labId: lab.id,
      });
    }
    for (const term of GLOSSARY_TERMS) {
      items.push({
        id: `glossary-${term.id}`,
        kind: 'glossary',
        title: term.symbol ? `${term.term} (${term.symbol})` : term.term,
        subtitle: `${term.beginnerExplanation} · ${term.mathNotation}`,
        meta: 'Glossary',
        labId: term.relatedLabs[0] ?? 'neuron',
      });
    }
    for (const ch of ENGINEERING_CHALLENGES) {
      items.push({
        id: `challenge-${ch.id}`,
        kind: 'challenge',
        title: ch.title,
        subtitle: ch.problemStatement,
        meta: `Challenge · L${ch.levelNumber}`,
      });
    }
    if (onOpenWorkspace) {
      items.unshift({
        id: 'workspace-python',
        kind: 'workspace',
        title: 'Python Engineering Workspace (Real Python 3.11 IDE)',
        subtitle: 'Write Python, inspect variables, load datasets, train models, debug exceptions, export PyTorch',
        meta: 'Workspace',
      });
    }
    return items;
  }, [onOpenWorkspace]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 10);
    return catalog
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.meta.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [catalog, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  const activateResult = (item: SearchResult | undefined) => {
    if (!item) return;
    if (item.kind === 'workspace' && onOpenWorkspace) {
      onOpenWorkspace();
    } else if (item.kind === 'lesson' && item.lessonId) {
      onSelectLesson(item.lessonId);
    } else if ((item.kind === 'lab' || item.kind === 'glossary') && item.labId) {
      onSelectLab(item.labId);
    } else {
      onOpenChallenges();
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search curriculum, labs, and equations"
    >
      <div
        className="w-full max-w-2xl studio-card overflow-hidden border-[1.5px] border-[var(--ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--line)] bg-[var(--sheet)]">
          <Search className="w-4 h-4 text-[var(--muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCursor((c) => Math.min(Math.max(0, results.length - 1), c + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCursor((c) => Math.max(0, c - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                activateResult(results[cursor]);
              }
            }}
            placeholder="Jump to lesson, laboratory, equation, or challenge..."
            className="flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted-2)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[var(--muted)] hover:text-[var(--ink)] px-1.5 py-0.5 rounded"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)]"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto divide-y divide-[var(--line-soft)]">
          {results.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--muted)]">
              No lessons, laboratories, or challenges match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === cursor;
              const Icon =
                item.kind === 'lesson'
                  ? BookOpen
                  : item.kind === 'lab'
                    ? FlaskConical
                    : item.kind === 'glossary'
                      ? HelpCircle
                      : Target;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setCursor(idx)}
                  onClick={() => activateResult(item)}
                  className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    active ? 'bg-[var(--card-2)]' : 'hover:bg-[var(--card-2)]/60'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 p-1.5 rounded-md border ${
                        active
                          ? 'bg-[var(--pop-bg)] border-[var(--ink)] text-[var(--ink)]'
                          : 'bg-[var(--sheet)] border-[var(--line)] text-[var(--muted)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ink)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)] shrink-0 mt-0.5">
                    {item.meta}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--line)] bg-[var(--paper-2)] flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span>{results.length} results indexed across 16 levels &amp; 22 labs</span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <CornerDownLeft className="w-3 h-3" /> Open · Esc Close
          </span>
        </div>
      </div>
    </div>
  );
};
