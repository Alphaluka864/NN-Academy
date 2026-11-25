import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import { createMLP, cloneMLP, createOptimizerMemory, DatasetId, MLPLayer } from '../../engine/mlp';
import {
  ArchitectureLayerSpec,
  ArchitectureRunSummary,
  DebuggerOpType,
  ExecutionBreakpointConfig,
  buildExecutionTrace,
  executeCustomArchitectureExperiment,
  exportArchitectureToPyTorch,
  validateArchitectureConfig,
} from '../../engine/executionDebugger';
import {
  archSpecsToPerformanceSpec,
  mlpLayersToPerformanceSpec,
} from '../../engine/performanceMetrics';
import { PerformanceMetricsDashboard } from './PerformanceMetricsDashboard';
import { ActivationType, LossType, SimulationSnapshot } from '../../types/academy';
import {
  Bug,
  Play,
  StepForward,
  RotateCcw,
  Pause,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Plus,
  Trash2,
  Copy,
  Check,
  ShieldAlert,
} from 'lucide-react';

interface ExecutionDebuggerLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
  showEmbeddedPerfMetrics?: boolean;
}

const DEFAULT_ARCH_SPECS: ArchitectureLayerSpec[] = [
  { id: 'l1', type: 'linear', inFeatures: 2, outFeatures: 4, activation: 'tanh', dropoutRate: 0, residual: false },
  { id: 'l2', type: 'linear', inFeatures: 4, outFeatures: 4, activation: 'relu', dropoutRate: 0.1, residual: true },
  { id: 'l3', type: 'linear', inFeatures: 4, outFeatures: 1, activation: 'sigmoid', dropoutRate: 0, residual: false },
];

export const ExecutionDebuggerLab: React.FC<ExecutionDebuggerLabProps> = ({
  onSnapshotChange,
  onValidationPass,
  showEmbeddedPerfMetrics = true,
}) => {
  const [subTab, setSubTab] = useState<'debugger' | 'arch-editor'>('debugger');

  // --- Debugger state ---
  const [scenario, setScenario] = useState<'nominal' | 'vanishing' | 'exploding' | 'nan-hazard'>('nominal');
  const [lossType, setLossType] = useState<LossType>('bce');
  const [optimizer, setOptimizer] = useState<'sgd' | 'adam'>('adam');
  const [learningRate, setLearningRate] = useState(0.08);
  const [inputX1, setInputX1] = useState(0.9);
  const [inputX2, setInputX2] = useState(-0.6);
  const [targetY, setTargetY] = useState(1);

  const [layers, setLayers] = useState<MLPLayer[]>(() =>
    createMLP([2, 3, 2, 1], 'tanh', 'sigmoid', 'xavier', 42)
  );
  const [stepCursor, setStepCursor] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [commitCount, setCommitCount] = useState(0);
  const [editedWeightVal, setEditedWeightVal] = useState<string>('0.50');
  const [paramHistory, setParamHistory] = useState<
    { step: number; event: string; w00: number; loss: number; pred: number }[]
  >([]);

  const [breakpoints, setBreakpoints] = useState<ExecutionBreakpointConfig>({
    breakOnLayer: null,
    breakOnOpType: null,
    breakOnNanInf: true,
    breakOnVanishingGrad: true,
    breakOnExplodingGrad: true,
  });

  // --- Architecture Editor state ---
  const [inputDim, setInputDim] = useState(2);
  const [batchSize, setBatchSize] = useState(16);
  const [archSpecs, setArchSpecs] = useState<ArchitectureLayerSpec[]>(DEFAULT_ARCH_SPECS);
  const [savedBaselineSpecs, setSavedBaselineSpecs] = useState<ArchitectureLayerSpec[] | null>(null);
  const [archDataset, setArchDataset] = useState<DatasetId>('xor');
  const [archExpResult, setArchExpResult] = useState<{
    primary: ArchitectureRunSummary;
    comparison: ArchitectureRunSummary | null;
  } | null>(null);
  const [copiedTorch, setCopiedTorch] = useState(false);

  const mem = useMemo(() => createOptimizerMemory(layers), [layers]);

  const trace = useMemo(
    () =>
      buildExecutionTrace({
        layers,
        input: [inputX1, inputX2],
        target: targetY,
        lossType,
        learningRate,
        optimizer,
        memory: mem,
        breakpoints,
      }),
    [layers, inputX1, inputX2, targetY, lossType, learningRate, optimizer, mem, breakpoints]
  );

  const clampedCursor = Math.min(stepCursor, Math.max(0, trace.steps.length - 1));
  const currentOp = trace.steps[clampedCursor];

  useEffect(() => {
    setEditedWeightVal((layers[0]?.weights[0]?.[0] ?? 0).toFixed(4));
  }, [layers]);

  const archValidation = useMemo(
    () => validateArchitectureConfig(archSpecs, inputDim, batchSize),
    [archSpecs, inputDim, batchSize]
  );

  const torchCode = useMemo(
    () => exportArchitectureToPyTorch(archSpecs, optimizer, learningRate),
    [archSpecs, optimizer, learningRate]
  );

  const debuggerPerfLayers = useMemo(() => mlpLayersToPerformanceSpec(layers), [layers]);
  const archPerfLayers = useMemo(() => archSpecsToPerformanceSpec(archSpecs), [archSpecs]);

  useEffect(() => {
    const activePerfLayers = subTab === 'debugger' ? debuggerPerfLayers : archPerfLayers;
    const activeTopo =
      subTab === 'debugger'
        ? `[${layers[0]?.inSize ?? 2}, ${layers.map((l) => l.outSize).join(', ')}]`
        : `[${inputDim}, ${archSpecs.map((s) => s.outFeatures).join(', ')}]`;
    onSnapshotChange({
      labId: 'debugger-arch-lab',
      title: 'Execution Inspector, Neural Debugger & Architecture Editor',
      selectedComponent:
        subTab === 'debugger'
          ? currentOp
            ? `${currentOp.label} (Step ${clampedCursor + 1}/${trace.steps.length})`
            : 'Trace Idle'
          : `Architecture (${archSpecs.length} layers, ${archValidation.totalParams} params)`,
      summaryMetrics:
        subTab === 'debugger'
          ? {
              OpType: currentOp?.opType ?? '—',
              Loss: Number.isFinite(trace.loss) ? trace.loss.toFixed(4) : 'NaN/Inf',
              MaxGrad: currentOp ? currentOp.maxAbsGrad.toExponential(2) : '0',
              GradCheck: trace.gradCheckPassed ? 'PASS' : 'FAIL',
            }
          : {
              Valid: archValidation.valid ? 'COMPATIBLE' : `${archValidation.errors.length} ERRORS`,
              Params: archValidation.totalParams,
              MACs: archValidation.totalMacs,
              ActVRAM: `${(archValidation.estimatedActivationBytesFp32 / 1024).toFixed(2)} KB`,
            },
      architectureLayers: activePerfLayers,
      architectureTopology: activeTopo,
    });
  }, [
    subTab,
    currentOp,
    clampedCursor,
    trace.steps.length,
    trace.loss,
    trace.gradCheckPassed,
    layers,
    inputDim,
    archSpecs,
    archValidation,
    debuggerPerfLayers,
    archPerfLayers,
    onSnapshotChange,
  ]);

  const loadScenario = (next: 'nominal' | 'vanishing' | 'exploding' | 'nan-hazard') => {
    setScenario(next);
    setStepCursor(0);
    setIsPaused(true);
    setCommitCount(0);
    setParamHistory([]);
    if (next === 'nominal') {
      setLearningRate(0.08);
      setLossType('bce');
      setOptimizer('adam');
      setLayers(createMLP([2, 3, 2, 1], 'tanh', 'sigmoid', 'xavier', 42));
    } else if (next === 'vanishing') {
      setLearningRate(0.04);
      setLossType('mse');
      setOptimizer('sgd');
      const net = createMLP([2, 4, 4, 4, 1], 'sigmoid', 'sigmoid', 'xavier', 99);
      // Saturate early layers deliberately
      net[0].weights = net[0].weights.map((r) => r.map((v) => v * 5.2));
      net[1].weights = net[1].weights.map((r) => r.map((v) => v * 4.5));
      setLayers(net);
    } else if (next === 'exploding') {
      setLearningRate(1.8);
      setLossType('mse');
      setOptimizer('sgd');
      const net = createMLP([2, 4, 4, 1], 'relu', 'linear', 'large', 17);
      net[0].weights = net[0].weights.map((r) => r.map((v) => v * 3.8));
      net[1].weights = net[1].weights.map((r) => r.map((v) => v * 3.8));
      setLayers(net);
    } else {
      setLearningRate(0.5);
      setLossType('bce');
      setOptimizer('sgd');
      const net = createMLP([2, 3, 1], 'relu', 'linear', 'large', 12);
      net[1].weights[0] = [1e6, -1e6, 1e6];
      setLayers(net);
    }
  };

  const handleApplyWeightOverride = () => {
    const val = parseFloat(editedWeightVal);
    if (!Number.isFinite(val)) return;
    const next = cloneMLP(layers);
    if (next[0]?.weights[0]) {
      next[0].weights[0][0] = val;
    }
    setLayers(next);
    setParamHistory((prev) => [
      {
        step: commitCount,
        event: 'Manual Patch W₁[0,0]',
        w00: val,
        loss: trace.loss,
        pred: trace.prediction,
      },
      ...prev.slice(0, 9),
    ]);
    onValidationPass?.('exploration-complete');
  };

  const handleRunToBreakpointOrCommit = () => {
    if (
      trace.triggeredBreakpointIndex !== null &&
      trace.triggeredBreakpointIndex > clampedCursor
    ) {
      setStepCursor(trace.triggeredBreakpointIndex);
      setIsPaused(true);
    } else {
      const nextStep = commitCount + 1;
      setParamHistory((prev) => [
        {
          step: nextStep,
          event: `${optimizer.toUpperCase()} Update`,
          w00: trace.updatedLayers[0]?.weights[0]?.[0] ?? 0,
          loss: trace.loss,
          pred: trace.prediction,
        },
        ...prev.slice(0, 9),
      ]);
      setLayers(trace.updatedLayers);
      setCommitCount(nextStep);
      setStepCursor(0);
      onValidationPass?.('exploration-complete');
    }
  };

  const handleRunArchExperiment = () => {
    if (!archValidation.valid) return;
    const res = executeCustomArchitectureExperiment({
      archA: archSpecs,
      archB: savedBaselineSpecs,
      datasetId: archDataset,
      epochs: 40,
      optimizer,
      learningRate,
      seed: 42,
    });
    setArchExpResult(res);
    onValidationPass?.('exploration-complete');
  };

  const addArchLayer = () => {
    const lastOut = archSpecs[archSpecs.length - 1]?.outFeatures ?? inputDim;
    setArchSpecs((prev) => [
      ...prev,
      {
        id: `l-${Date.now()}`,
        type: 'linear',
        inFeatures: lastOut,
        outFeatures: lastOut,
        activation: 'relu',
        dropoutRate: 0,
        residual: false,
      },
    ]);
  };

  const updateArchLayer = (idx: number, patch: Partial<ArchitectureLayerSpec>) => {
    setArchSpecs((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const flagBadgeColor = (flag: string) => {
    if (flag === 'nan-inf' || flag === 'exploding-grad') return 'border-[var(--amber)] text-[var(--amber)]';
    return 'border-[var(--teal)] text-[var(--teal)]';
  };

  return (
    <LabShell
      title="Computation Debugger & Visual Architecture Studio"
      subtitle="Step through exact matrix operations, set anomaly breakpoints, inspect parameter updates, and validate exportable PyTorch architectures"
      selectedComponent={
        subTab === 'debugger'
          ? currentOp?.label ?? 'Operation Trace'
          : `Architecture (${archSpecs.length} Layers)`
      }
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('debugger')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 font-semibold whitespace-nowrap shrink-0 ${
                subTab === 'debugger' ? 'btn-pop' : 'btn-studio'
              }`}
            >
              <Bug className="w-3.5 h-3.5" />
              01. Execution Inspector &amp; Debugger
            </button>
            <button
              type="button"
              onClick={() => setSubTab('arch-editor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 font-semibold whitespace-nowrap shrink-0 ${
                subTab === 'arch-editor' ? 'btn-pop' : 'btn-studio'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              02. Visual Architecture Editor &amp; PyTorch Export
            </button>
          </div>
          <span className="font-mono tabular-nums text-[var(--muted)]">
            {subTab === 'debugger' ? (
              <>
                Grad Check:{' '}
                <strong className={trace.gradCheckPassed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'}>
                  {trace.gradCheckPassed ? 'PASS' : 'DIFF'} ({trace.gradCheckMaxError.toExponential(1)})
                </strong>{' '}
                · Updates Applied: {commitCount}
              </>
            ) : (
              <strong className={archValidation.valid ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'}>
                {archValidation.valid
                  ? `VALID GRAPH · ${archValidation.totalParams} params`
                  : `${archValidation.errors.length} SHAPE ERROR(S)`}
              </strong>
            )}
          </span>
        </div>
      }
      visualView={
        subTab === 'debugger' ? (
          <div className="space-y-4">
            {/* Breakpoint / Numerical Error Banner */}
            {trace.triggeredBreakpointReason && (
              <div className="studio-card-inset p-3 border-[var(--amber)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--amber)]">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Breakpoint Armed · {trace.triggeredBreakpointReason} (Op #{(trace.triggeredBreakpointIndex ?? 0) + 1})
                </span>
                <button
                  type="button"
                  onClick={() => setStepCursor(trace.triggeredBreakpointIndex ?? 0)}
                  className="btn-studio px-2.5 py-1 text-[11px] font-mono font-semibold"
                >
                  Jump to Breakpoint
                </button>
              </div>
            )}

            {/* SVG Computational Graph DAG Trace */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  Computational Graph Trace ({trace.steps.length} Ops · {trace.totalTraceMemoryBytes} B total tensor footprint)
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  {isPaused ? 'PAUSED' : 'RUNNING'} · Op {clampedCursor + 1} / {trace.steps.length}
                </span>
              </div>
              <svg
                viewBox="0 0 640 72"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]"
              >
                {trace.steps.map((step, idx) => {
                  const spacing = 610 / Math.max(1, trace.steps.length);
                  const cx = 20 + idx * spacing + spacing * 0.4;
                  const isActive = step.opIndex === clampedCursor;
                  const isBp = trace.triggeredBreakpointIndex === step.opIndex;
                  const isBack =
                    step.opType.startsWith('backward') || step.opType === 'optimizer_update';
                  const cy = isBack ? 48 : 24;
                  return (
                    <g key={`dag-${step.opIndex}`}>
                      {idx < trace.steps.length - 1 && (
                        <line
                          x1={cx}
                          y1={cy}
                          x2={20 + (idx + 1) * spacing + spacing * 0.4}
                          y2={
                            trace.steps[idx + 1].opType.startsWith('backward') ||
                            trace.steps[idx + 1].opType === 'optimizer_update'
                              ? 48
                              : 24
                          }
                          stroke="var(--line-strong)"
                          strokeWidth={1.2}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? 7 : isBp ? 6 : 4.5}
                        fill={
                          isBp
                            ? 'var(--amber)'
                            : isActive
                              ? 'var(--teal)'
                              : isBack
                                ? 'var(--violet)'
                                : 'var(--ink-2)'
                        }
                        stroke={isActive ? 'var(--ink)' : 'none'}
                        strokeWidth={isActive ? 1.8 : 0}
                      />
                    </g>
                  );
                })}
                <text x={14} y={14} style={{ fill: 'var(--muted)' }} className="text-[9px] font-mono">
                  Forward Graph
                </text>
                <text x={14} y={66} style={{ fill: 'var(--violet)' }} className="text-[9px] font-mono">
                  Backward Adjoint &amp; Updates
                </text>
              </svg>
            </div>

            {/* Operation Timeline Strip */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto p-1">
                {trace.steps.map((step) => {
                  const isActive = step.opIndex === clampedCursor;
                  const isBp = trace.triggeredBreakpointIndex === step.opIndex;
                  const hasAlert = step.flags.length > 0;
                  return (
                    <button
                      key={step.opIndex}
                      type="button"
                      onClick={() => {
                        setStepCursor(step.opIndex);
                        setIsPaused(true);
                      }}
                      className={`p-2 rounded-lg border text-left text-[11px] transition-colors ${
                        isActive
                          ? 'bg-[var(--pop-bg)] border-[var(--ink)] text-[var(--ink)] font-semibold'
                          : hasAlert
                            ? 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--ink)]'
                            : 'studio-card-inset text-[var(--ink-2)] hover:border-[var(--ink)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                        <span>#{step.opIndex + 1} · {step.memoryBytes}B</span>
                        {isBp && <span className="text-[var(--amber)] font-bold">● BP</span>}
                        {!isBp && hasAlert && <AlertTriangle className="w-3 h-3 text-[var(--amber)]" />}
                      </div>
                      <div className="truncate mt-0.5">{step.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Operation Tensor & Gradient Inspector */}
            {currentOp && (
              <div className="studio-card-inset p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-[var(--teal)] uppercase font-bold">
                      {currentOp.opType} · Mem Footprint {currentOp.memoryBytes} Bytes FP32
                    </div>
                    <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                      Op #{currentOp.opIndex + 1}: {currentOp.label}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {currentOp.flags.map((f) => (
                      <span
                        key={f}
                        className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${flagBadgeColor(f)}`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-[var(--paper)] border border-[var(--line)] font-mono text-xs text-[var(--ink)]">
                  {currentOp.formula}
                </div>

                <p className="text-xs text-[var(--ink-2)]">{currentOp.note}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                  <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-1">
                    <div className="text-[11px] text-[var(--muted)]">
                      Input Tensor {currentOp.inputShape}
                    </div>
                    <div className="text-[var(--ink)] break-all">
                      [{currentOp.inputPreview.map((v) => (Number.isFinite(v) ? v.toFixed(4) : String(v))).join(', ')}]
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-1">
                    <div className="text-[11px] text-[var(--muted)]">
                      Output Tensor {currentOp.outputShape}
                    </div>
                    <div className="text-[var(--teal)] font-semibold break-all">
                      [{currentOp.outputPreview.map((v) => (Number.isFinite(v) ? v.toFixed(4) : String(v))).join(', ')}]
                    </div>
                  </div>
                </div>

                {currentOp.weightPreview && (
                  <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] font-mono text-[11px] tabular-nums space-y-1 overflow-x-auto">
                    <div className="text-[var(--muted)]">
                      {currentOp.opType === 'backward_linear'
                        ? 'Weight Gradient Matrix ∂L/∂W'
                        : 'Weight Matrix Slice W'}
                    </div>
                    {currentOp.weightPreview.map((row, ri) => (
                      <div key={ri} className="text-[var(--ink-2)]">
                        r{ri}: [{row.map((v) => (Number.isFinite(v) ? v.toFixed(4) : String(v))).join(', ')}]
                      </div>
                    ))}
                  </div>
                )}

                {currentOp.paramDeltaPreview && (
                  <div className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] font-mono text-[11px] tabular-nums space-y-1 overflow-x-auto">
                    <div className="text-[var(--emerald)] font-semibold">
                      Parameter Update ΔW Applied
                    </div>
                    {currentOp.paramDeltaPreview.map((row, ri) => (
                      <div key={ri} className="text-[var(--ink-2)]">
                        Δr{ri}: [{row.map((v) => v.toExponential(2)).join(', ')}]
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Parameter Tracking History */}
            <div className="studio-card-inset p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-[var(--ink)]">
                  Parameter Tracking History ({paramHistory.length} recorded updates)
                </span>
                <span className="font-mono text-[11px] text-[var(--teal)] tabular-nums">
                  Current W₁[0,0] = {(layers[0]?.weights[0]?.[0] ?? 0).toFixed(4)}
                </span>
              </div>
              {paramHistory.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <thead className="border-b border-[var(--line)] text-[var(--muted)]">
                      <tr>
                        <th className="py-1 pr-2">Step</th>
                        <th className="py-1 pr-2">Event</th>
                        <th className="py-1 pr-2">W₁[0,0]</th>
                        <th className="py-1 pr-2">Loss</th>
                        <th className="py-1">Pred ŷ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)] text-[var(--ink-2)]">
                      {paramHistory.map((h, i) => (
                        <tr key={i}>
                          <td className="py-1 pr-2">#{h.step}</td>
                          <td className="py-1 pr-2 text-[var(--ink)]">{h.event}</td>
                          <td className="py-1 pr-2 text-[var(--teal)]">{h.w00.toFixed(4)}</td>
                          <td className="py-1 pr-2">{Number.isFinite(h.loss) ? h.loss.toFixed(4) : 'NaN'}</td>
                          <td className="py-1">{Number.isFinite(h.pred) ? h.pred.toFixed(4) : 'NaN'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-[11px] text-[var(--muted)]">
                  Click &quot;Apply Update&quot; or patch W₁[0,0] to record live parameter evolution across steps.
                </div>
              )}
            </div>

            {showEmbeddedPerfMetrics && (
              <PerformanceMetricsDashboard
                layers={debuggerPerfLayers}
                topologyLabel={`[${layers[0]?.inSize ?? 2}, ${layers.map((l) => l.outSize).join(', ')}]`}
                defaultBatchSize={1}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Validation Status Banner */}
            <div
              className={`studio-card-inset p-3.5 text-xs space-y-1.5 ${
                archValidation.valid ? 'border-[var(--emerald)]' : 'border-[var(--amber)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-display font-bold ${
                    archValidation.valid ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                  }`}
                >
                  {archValidation.valid ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  {archValidation.valid
                    ? 'Architectural Tensor Shapes Validated — Ready to Execute or Export'
                    : 'Architectural Compatibility Error Detected'}
                </span>
                <button
                  type="button"
                  onClick={addArchLayer}
                  className="btn-pop inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  Add Layer
                </button>
              </div>
              {archValidation.errors.map((err) => (
                <div key={err} className="text-[var(--amber)] font-mono">
                  • {err}
                </div>
              ))}
              {archValidation.warnings.map((w) => (
                <div key={w} className="text-[var(--muted)] font-mono">
                  ⚠ {w}
                </div>
              ))}
            </div>

            {/* Visual Layer Stack Cards */}
            <div className="space-y-2.5">
              {archSpecs.map((layer, idx) => (
                <div key={layer.id} className="studio-card-inset p-3.5 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-[var(--ink)]">
                      Layer {idx + 1} · Dense Linear ({layer.inFeatures} → {layer.outFeatures})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--teal)] tabular-nums">
                        {layer.inFeatures * layer.outFeatures + layer.outFeatures} params
                      </span>
                      {archSpecs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setArchSpecs((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 rounded text-[var(--muted)] hover:text-[var(--amber)]"
                          aria-label={`Remove layer ${idx + 1}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono tabular-nums">
                    <div>
                      <label className="block font-sans text-[10px] text-[var(--muted)] mb-0.5">
                        inFeatures
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={256}
                        value={layer.inFeatures}
                        onChange={(e) =>
                          updateArchLayer(idx, {
                            inFeatures: Math.max(1, parseInt(e.target.value, 10) || 1),
                          })
                        }
                        className="w-full px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label className="block font-sans text-[10px] text-[var(--muted)] mb-0.5">
                        outFeatures
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={256}
                        value={layer.outFeatures}
                        onChange={(e) => {
                          const nextOut = Math.max(1, parseInt(e.target.value, 10) || 1);
                          setArchSpecs((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, outFeatures: nextOut }
                                : i === idx + 1
                                  ? { ...item, inFeatures: nextOut }
                                  : item
                            )
                          );
                        }}
                        className="w-full px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label className="block font-sans text-[10px] text-[var(--muted)] mb-0.5">
                        Activation
                      </label>
                      <select
                        value={layer.activation}
                        onChange={(e) =>
                          updateArchLayer(idx, { activation: e.target.value as ActivationType })
                        }
                        className="w-full px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                      >
                        <option value="tanh">tanh</option>
                        <option value="relu">relu</option>
                        <option value="leaky_relu">leaky_relu</option>
                        <option value="gelu">gelu</option>
                        <option value="sigmoid">sigmoid</option>
                        <option value="linear">linear</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-sans text-[10px] text-[var(--muted)] mb-0.5">
                        Dropout p
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={0.8}
                        step={0.1}
                        value={layer.dropoutRate ?? 0}
                        onChange={(e) =>
                          updateArchLayer(idx, {
                            dropoutRate: Math.max(0, Math.min(0.9, parseFloat(e.target.value) || 0)),
                          })
                        }
                        className="w-full px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--ink-2)] pb-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(layer.residual)}
                          onChange={(e) => updateArchLayer(idx, { residual: e.target.checked })}
                          className="accent-[var(--teal)]"
                        />
                        Residual Skip
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Architecture Experiment Results (A vs B) */}
            {archExpResult && (
              <div className="studio-card-inset p-4 space-y-3 border-[var(--teal)]/60 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-bold text-[var(--teal)]">
                    [BROWSER SIMULATION] Live Training Comparison on {archDataset.toUpperCase()} (40 Epochs)
                  </span>
                </div>
                <div className={`grid grid-cols-1 gap-3 font-mono tabular-nums ${archExpResult.comparison ? 'sm:grid-cols-2' : ''}`}>
                  {[archExpResult.primary, ...(archExpResult.comparison ? [archExpResult.comparison] : [])].map((run) => (
                    <div key={run.label} className="p-3 rounded-lg bg-[var(--paper)] border border-[var(--line)] space-y-1">
                      <div className="font-display font-bold text-[var(--ink)]">{run.label} · {run.topology}</div>
                      <div className="text-[var(--muted)]">
                        Params: {run.params} · MACs: {run.macs} · Act Mem: {run.activationMemoryKB.toFixed(2)} KB
                      </div>
                      <div className="text-[var(--teal)] font-bold">
                        Val Acc: {(run.finalValAcc * 100).toFixed(1)}% · Val Loss: {run.finalValLoss.toFixed(4)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PyTorch Export Code Preview */}
            <div className="studio-card-inset overflow-hidden">
              <div className="px-3.5 py-2 flex items-center justify-between bg-[var(--paper-2)] border-b border-[var(--line)]">
                <span className="text-xs font-display font-bold text-[var(--ink)]">
                  Generated PyTorch nn.Module Implementation
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(torchCode).catch(() => {});
                    }
                    setCopiedTorch(true);
                    window.setTimeout(() => setCopiedTorch(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {copiedTorch ? (
                    <Check className="w-3 h-3 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedTorch ? 'Copied' : 'Copy PyTorch'}
                </button>
              </div>
              <pre className="p-3.5 font-mono text-xs overflow-x-auto leading-relaxed text-[var(--ink-2)]">
                {torchCode}
              </pre>
            </div>

            {showEmbeddedPerfMetrics && (
              <PerformanceMetricsDashboard
                key={`arch-perf-${batchSize}`}
                layers={archPerfLayers}
                topologyLabel={`[${inputDim}, ${archSpecs.map((s) => s.outFeatures).join(', ')}]`}
                defaultBatchSize={batchSize}
              />
            )}
          </div>
        )
      }
      mathematicalView={
        subTab === 'debugger' ? (
          <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
            <div className="text-[var(--ink)] font-semibold">
              Central Finite-Difference Gradient Check (ε = 1e-4)
            </div>
            <div>
              [L(W₀ + ε) − L(W₀ − ε)] / (2ε) vs Analytical ∂L/∂W₀₀₁ → Max Error ={' '}
              <strong className={trace.gradCheckPassed ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'}>
                {trace.gradCheckMaxError.toExponential(3)}
              </strong>{' '}
              ({trace.gradCheckPassed ? 'PASS < 1e-3' : 'MISMATCH'})
            </div>
            <div>
              Forward Prediction ŷ = {Number.isFinite(trace.prediction) ? trace.prediction.toFixed(5) : 'NaN/Inf'} · Target y = {trace.target} · Loss ={' '}
              {Number.isFinite(trace.loss) ? trace.loss.toFixed(5) : 'NaN/Inf'}
            </div>
          </div>
        ) : (
          <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
            <div className="text-[var(--ink)] font-semibold">Tensor Shape Pipeline</div>
            {archValidation.layerShapes.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )
      }
      computationalView={
        subTab === 'debugger' ? (
          <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
            <div>
              Network Topology: [{layers[0]?.inSize}, {layers.map((l) => l.outSize).join(', ')}] · Optimizer:{' '}
              {optimizer.toUpperCase()} (η = {learningRate})
            </div>
            <div>
              Peak Step Signal: |val| = {currentOp?.maxAbsValue.toExponential(2) ?? '0'} · |grad| ={' '}
              {currentOp?.maxAbsGrad.toExponential(2) ?? '0'} · Op Memory = {currentOp?.memoryBytes ?? 0} B (Total Trace:{' '}
              {trace.totalTraceMemoryBytes} B)
            </div>
          </div>
        ) : (
          <div className="studio-card-inset p-4 font-mono text-xs space-y-1.5 text-[var(--ink-2)] tabular-nums">
            <div>
              Total Parameters: <strong>{archValidation.totalParams}</strong> · Forward MACs/sample:{' '}
              <strong>{archValidation.totalMacs}</strong>
            </div>
            <div>
              Estimated FP32 Activation Memory (Batch={batchSize}):{' '}
              <strong>{(archValidation.estimatedActivationBytesFp32 / 1024).toFixed(2)} KB</strong>
            </div>
          </div>
        )
      }
      controls={
        subTab === 'debugger' ? (
          <div className="space-y-3.5 text-xs">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPaused(true);
                  setStepCursor((c) => Math.min(trace.steps.length - 1, c + 1));
                }}
                className="btn-pop flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold"
              >
                <StepForward className="w-3.5 h-3.5" />
                Step Op
              </button>
              <button
                type="button"
                onClick={handleRunToBreakpointOrCommit}
                className="btn-studio flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {trace.triggeredBreakpointIndex !== null && trace.triggeredBreakpointIndex > clampedCursor
                  ? 'Run to BP'
                  : 'Apply Update'}
              </button>
              <button
                type="button"
                onClick={() => loadScenario(scenario)}
                className="btn-studio p-2"
                aria-label="Reset debugger"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <div className="font-semibold text-[var(--muted)] mb-1.5">Failure &amp; Debug Scenarios</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'nominal' as const, label: 'Nominal Trace' },
                  { id: 'vanishing' as const, label: 'Vanishing Grad' },
                  { id: 'exploding' as const, label: 'Exploding Grad' },
                  { id: 'nan-hazard' as const, label: 'NaN / Overflow' },
                ].map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => loadScenario(sc.id)}
                    className={`px-2 py-1.5 text-[11px] font-semibold ${
                      scenario === sc.id ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-card-inset p-3 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">Live Parameter Edit (Mid-Trace)</div>
              <div className="flex gap-1.5 font-mono">
                <input
                  type="text"
                  value={editedWeightVal}
                  onChange={(e) => setEditedWeightVal(e.target.value)}
                  className="flex-1 px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                  aria-label="W1[0][0] weight override"
                />
                <button
                  type="button"
                  onClick={handleApplyWeightOverride}
                  className="btn-pop px-2.5 py-1 text-[11px] font-sans"
                >
                  Patch W₁[0,0]
                </button>
              </div>
            </div>

            <div className="studio-card-inset p-3 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">Debugger Breakpoints</div>
              <select
                value={breakpoints.breakOnOpType ?? ''}
                onChange={(e) =>
                  setBreakpoints((prev) => ({
                    ...prev,
                    breakOnOpType: (e.target.value || null) as DebuggerOpType | 'all' | null,
                  }))
                }
                className="w-full px-2 py-1 rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
              >
                <option value="">No Op-Type Breakpoint</option>
                <option value="forward_activation">Break on Forward Activation</option>
                <option value="backward_activation">Break on Backward ∂L/∂z</option>
                <option value="backward_linear">Break on Weight Gradients</option>
                <option value="optimizer_update">Break on Optimizer Update</option>
              </select>
              <label className="flex items-center gap-2 cursor-pointer text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={breakpoints.breakOnNanInf}
                  onChange={(e) =>
                    setBreakpoints((prev) => ({ ...prev, breakOnNanInf: e.target.checked }))
                  }
                  className="accent-[var(--teal)]"
                />
                <span>Break on NaN / Inf</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={breakpoints.breakOnVanishingGrad}
                  onChange={(e) =>
                    setBreakpoints((prev) => ({ ...prev, breakOnVanishingGrad: e.target.checked }))
                  }
                  className="accent-[var(--teal)]"
                />
                <span>Break on Vanishing (&lt; 1e-4)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={breakpoints.breakOnExplodingGrad}
                  onChange={(e) =>
                    setBreakpoints((prev) => ({ ...prev, breakOnExplodingGrad: e.target.checked }))
                  }
                  className="accent-[var(--teal)]"
                />
                <span>Break on Exploding (&gt; 10)</span>
              </label>
            </div>

            <SliderRow label="Input x₁" value={inputX1} min={-2} max={2} step={0.1} onChange={setInputX1} />
            <SliderRow label="Input x₂" value={inputX2} min={-2} max={2} step={0.1} onChange={setInputX2} />
            <SliderRow
              label="Learning Rate η"
              value={learningRate}
              min={0.01}
              max={2.0}
              step={0.05}
              onChange={setLearningRate}
            />
          </div>
        ) : (
          <div className="space-y-3.5 text-xs">
            <div className="studio-card-inset p-3 space-y-2">
              <div className="font-display font-bold text-[var(--ink)]">
                Execute &amp; Compare Architectures
              </div>
              <select
                value={archDataset}
                onChange={(e) => setArchDataset(e.target.value as DatasetId)}
                className="w-full px-2 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
              >
                <option value="xor">XOR Quadrants</option>
                <option value="circle">Concentric Circle</option>
                <option value="moons">Two Moons</option>
              </select>
              <button
                type="button"
                onClick={handleRunArchExperiment}
                disabled={!archValidation.valid}
                className="btn-pop w-full py-2 text-xs font-semibold"
              >
                Execute Arch Experiment (A{savedBaselineSpecs ? ' vs B' : ''})
              </button>
              <button
                type="button"
                onClick={() => setSavedBaselineSpecs(archSpecs.map((s) => ({ ...s })))}
                className="btn-studio w-full py-1.5 text-xs font-semibold"
              >
                {savedBaselineSpecs
                  ? `Update Baseline B (${savedBaselineSpecs.length} Layers Saved)`
                  : 'Save Current Arch as Baseline B'}
              </button>
            </div>

            <SliderRow label="Input Dimension" value={inputDim} min={1} max={64} step={1} onChange={setInputDim} />
            <SliderRow label="Batch Size" value={batchSize} min={1} max={128} step={1} onChange={setBatchSize} />
            <button
              type="button"
              onClick={() => {
                setInputDim(2);
                setArchSpecs(DEFAULT_ARCH_SPECS);
              }}
              className="btn-studio w-full py-2 text-xs font-semibold"
            >
              Reset Default Residual MLP
            </button>
            <button
              type="button"
              onClick={() => {
                // Inject intentional mismatch to demonstrate validator
                setArchSpecs((prev) =>
                  prev.map((l, i) => (i === 1 ? { ...l, inFeatures: l.inFeatures + 3, residual: true } : l))
                );
              }}
              className="btn-studio w-full py-2 text-xs font-semibold border-[var(--amber)] text-[var(--amber)]"
            >
              Inject Shape Mismatch Test
            </button>
          </div>
        )
      }
    />
  );
};
