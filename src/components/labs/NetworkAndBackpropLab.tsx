import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  createMLP,
  cloneMLP,
  forwardSample,
  backpropSample,
  numericalGradientCheck,
  computeGradientFlowStats,
  verifyAllLayerGradients,
  applyBatchTrainingStep,
  createOptimizerMemory,
  countParameters,
  evaluateDataset,
  generateDataset,
  DatasetId,
  MLPLayer,
} from '../../engine/mlp';
import { LOSSES } from '../../engine/losses';
import { mlpLayersToPerformanceSpec } from '../../engine/performanceMetrics';
import { PerformanceMetricsDashboard } from './PerformanceMetricsDashboard';
import { ActivationType, LossType, SimulationSnapshot } from '../../types/academy';
import {
  Play,
  Pause,
  RotateCcw,
  StepForward,
  Plus,
  Minus,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';

interface NetworkBackpropLabProps {
  mode: 'network-builder' | 'forward-prop' | 'backprop';
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (
    type: 'mlp-xor-solve' | 'mlp-xor-minimal' | 'backprop-step-reduce' | 'exploration-complete'
  ) => void;
  showEmbeddedPerfMetrics?: boolean;
}

export const NetworkAndBackpropLab: React.FC<NetworkBackpropLabProps> = ({
  mode,
  onSnapshotChange,
  onValidationPass,
  showEmbeddedPerfMetrics = true,
}) => {
  const initialHidden = mode === 'backprop' ? [2] : mode === 'forward-prop' ? [3, 2] : [4, 3];
  const [hiddenSizes, setHiddenSizes] = useState<number[]>(initialHidden);
  const [hiddenAct, setHiddenAct] = useState<ActivationType>('tanh');
  const [datasetId, setDatasetId] = useState<DatasetId>('xor');
  const [learningRate, setLearningRate] = useState(mode === 'network-builder' ? 0.08 : 0.25);
  const [lossType, setLossType] = useState<LossType>(mode === 'network-builder' ? 'bce' : 'mse');

  const [layers, setLayers] = useState<MLPLayer[]>(() =>
    createMLP([2, ...initialHidden, 1], 'tanh', 'sigmoid', 'xavier', 42)
  );
  const layersRef = useRef<MLPLayer[]>(layers);
  const memoryRef = useRef(createOptimizerMemory(layers));
  layersRef.current = layers;

  // Sample probe for single-step forward & backprop inspection
  const [sampleX1, setSampleX1] = useState(0.8);
  const [sampleX2, setSampleX2] = useState(-0.7);
  const [sampleTarget, setSampleTarget] = useState(1.0);

  // Step-by-step execution states
  const [activeLayerStep, setActiveLayerStep] = useState<number>(
    mode === 'forward-prop' ? 1 : layers.length
  );
  const [bpPhase, setBpPhase] = useState<'forward' | 'loss' | 'backward' | 'updated'>('forward');
  const [prevLossBeforeUpdate, setPrevLossBeforeUpdate] = useState<number | null>(null);
  const [selectedNode, setSelectedNode] = useState<{ layer: number; neuron: number }>({
    layer: 1,
    neuron: 0,
  });

  // Auto-training loop state
  const [isTraining, setIsTraining] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [lossHistory, setLossHistory] = useState<number[]>([]);

  const points = useMemo(() => generateDataset(datasetId, 80, 0.08, 101), [datasetId]);
  const paramCounts = useMemo(() => countParameters(layers), [layers]);
  const perfLayers = useMemo(() => mlpLayersToPerformanceSpec(layers), [layers]);

  const rebuildNetwork = (nextHidden: number[], nextAct: ActivationType, nextSeed = 42) => {
    setIsTraining(false);
    const nextLayers = createMLP([2, ...nextHidden, 1], nextAct, 'sigmoid', 'xavier', nextSeed);
    layersRef.current = nextLayers;
    setLayers(nextLayers);
    memoryRef.current = createOptimizerMemory(nextLayers);
    setEpoch(0);
    setLossHistory([]);
    setPrevLossBeforeUpdate(null);
    setBpPhase('forward');
    setActiveLayerStep(mode === 'forward-prop' ? 1 : nextLayers.length);
    setSelectedNode({ layer: 1, neuron: 0 });
  };

  useEffect(() => {
    if (mode !== 'forward-prop') {
      setActiveLayerStep(layers.length);
    }
  }, [layers.length, mode]);

  const backpropInfo = useMemo(
    () => backpropSample(layers, [sampleX1, sampleX2], sampleTarget, lossType),
    [layers, sampleX1, sampleX2, sampleTarget, lossType]
  );

  const gradFlowStats = useMemo(() => computeGradientFlowStats(backpropInfo), [backpropInfo]);

  const fullGradCheck = useMemo(
    () => verifyAllLayerGradients(layers, [sampleX1, sampleX2], sampleTarget, lossType, 1e-4),
    [layers, sampleX1, sampleX2, sampleTarget, lossType]
  );

  const metrics = useMemo(
    () => evaluateDataset(layers, points, lossType),
    [layers, points, lossType]
  );

  useEffect(() => {
    if (mode === 'network-builder' && datasetId === 'xor') {
      if (metrics.valAcc >= 0.9) {
        onValidationPass?.('mlp-xor-solve');
      }
      if (metrics.valAcc >= 0.92 && paramCounts.total <= 25) {
        onValidationPass?.('mlp-xor-minimal');
      }
    }
  }, [mode, datasetId, metrics.valAcc, paramCounts.total, onValidationPass]);

  useEffect(() => {
    const topo = `[${layers[0]?.inSize ?? 2}, ${layers.map((l) => l.outSize).join(', ')}]`;
    onSnapshotChange({
      labId: mode,
      title:
        mode === 'network-builder'
          ? 'Visual Neural Network Builder'
          : mode === 'forward-prop'
            ? 'Forward Propagation Stepper'
            : 'Visual Backpropagation Engine',
      selectedComponent: `Layer ${selectedNode.layer} · Neuron ${selectedNode.neuron}`,
      summaryMetrics: {
        Architecture: topo,
        Parameters: paramCounts.total,
        SampleLoss: backpropInfo.loss.toFixed(4),
        GradNorm: backpropInfo.gradNorm.toFixed(4),
        ValAcc: `${(metrics.valAcc * 100).toFixed(1)}%`,
      },
      architectureLayers: perfLayers,
      architectureTopology: topo,
    });
  }, [
    mode,
    selectedNode,
    layers,
    perfLayers,
    paramCounts.total,
    backpropInfo.loss,
    backpropInfo.gradNorm,
    metrics.valAcc,
    onSnapshotChange,
  ]);

  // Training interval loop
  useEffect(() => {
    if (!isTraining) return;
    const timer = window.setInterval(() => {
      const next = cloneMLP(layersRef.current);
      applyBatchTrainingStep(next, memoryRef.current, points, {
        learningRate,
        lossType,
        optimizer: 'adam',
      });
      const ev = evaluateDataset(next, points, lossType);
      layersRef.current = next;
      setLayers(next);
      setLossHistory((h) => [...h.slice(-60), ev.trainLoss]);
      setEpoch((e) => e + 1);
    }, 90);
    return () => window.clearInterval(timer);
  }, [isTraining, points, learningRate, lossType]);

  const handleBackpropUpdate = () => {
    const before = backpropInfo.loss;
    const next = cloneMLP(layers);
    for (let l = 0; l < next.length; l++) {
      const gc = backpropInfo.gradientCaches[l];
      for (let i = 0; i < next[l].outSize; i++) {
        next[l].biases[i] -= learningRate * gc.dL_db[i];
        for (let j = 0; j < next[l].inSize; j++) {
          next[l].weights[i][j] -= learningRate * gc.dL_dW[i][j];
        }
      }
    }
    setLayers(next);
    setPrevLossBeforeUpdate(before);
    setBpPhase('updated');

    const after = backpropSample(next, [sampleX1, sampleX2], sampleTarget, lossType).loss;
    if (after < before) {
      onValidationPass?.('backprop-step-reduce');
    }
  };

  const updateSelectedWeight = (inIdx: number, nextVal: number) => {
    if (!Number.isFinite(nextVal)) return;
    setIsTraining(false);
    const clamped = Math.max(-5, Math.min(5, Number(nextVal.toFixed(4))));
    const next = cloneMLP(layers);
    const layerIdx = Math.max(0, Math.min(next.length - 1, selectedNode.layer - 1));
    const neuronIdx = Math.max(
      0,
      Math.min((next[layerIdx]?.outSize ?? 1) - 1, selectedNode.neuron)
    );
    if (next[layerIdx]?.weights[neuronIdx]?.[inIdx] !== undefined) {
      next[layerIdx].weights[neuronIdx][inIdx] = clamped;
      layersRef.current = next;
      setLayers(next);
      setPrevLossBeforeUpdate(null);
    }
  };

  const updateSelectedBias = (nextVal: number) => {
    if (!Number.isFinite(nextVal)) return;
    setIsTraining(false);
    const clamped = Math.max(-5, Math.min(5, Number(nextVal.toFixed(4))));
    const next = cloneMLP(layers);
    const layerIdx = Math.max(0, Math.min(next.length - 1, selectedNode.layer - 1));
    const neuronIdx = Math.max(
      0,
      Math.min((next[layerIdx]?.outSize ?? 1) - 1, selectedNode.neuron)
    );
    if (next[layerIdx]?.biases[neuronIdx] !== undefined) {
      next[layerIdx].biases[neuronIdx] = clamped;
      layersRef.current = next;
      setLayers(next);
      setPrevLossBeforeUpdate(null);
    }
  };

  // Numerical gradient check for selected neuron's first weight
  const inspectLayerIdx = Math.max(0, Math.min(layers.length - 1, selectedNode.layer - 1));
  const inspectNeuronIdx = Math.max(
    0,
    Math.min((layers[inspectLayerIdx]?.outSize ?? 1) - 1, selectedNode.neuron)
  );
  const gradCheck = useMemo(
    () =>
      numericalGradientCheck(
        layers,
        [sampleX1, sampleX2],
        sampleTarget,
        lossType,
        inspectLayerIdx,
        inspectNeuronIdx,
        0
      ),
    [layers, sampleX1, sampleX2, sampleTarget, lossType, inspectLayerIdx, inspectNeuronIdx]
  );

  // Build SVG node coordinates
  const layerDisplaySizes = [2, ...hiddenSizes, 1];
  const svgW = 500;
  const svgH = 246;
  const layerPositions = layerDisplaySizes.map((count, lIdx) => {
    const x = 58 + (lIdx / Math.max(1, layerDisplaySizes.length - 1)) * (svgW - 116);
    return Array.from({ length: count }, (_, nIdx) => {
      const y = 36 + ((nIdx + 1) / (count + 1)) * (svgH - 54);
      return { x, y };
    });
  });

  // 2D decision boundary grid for network-builder mode
  const boundaryCells = useMemo(() => {
    if (mode !== 'network-builder') return [];
    const res = 14;
    const cells: { x: number; y: number; prob: number }[] = [];
    for (let r = 0; r < res; r++) {
      for (let c = 0; c < res; c++) {
        const vx = -1.1 + (c / (res - 1)) * 2.2;
        const vy = 1.1 - (r / (res - 1)) * 2.2;
        const out = forwardSample(layers, [vx, vy]).output[0] ?? 0;
        cells.push({ x: c, y: r, prob: out });
      }
    }
    return cells;
  }, [mode, layers]);

  const title =
    mode === 'network-builder'
      ? 'Level 3 · Visual Neural Network Builder'
      : mode === 'forward-prop'
        ? 'Level 5 · Layer-by-Layer Forward Propagation'
        : 'Level 7 · Visual Backpropagation Engine';

  const activeForwardIdx = Math.max(0, Math.min(layers.length - 1, activeLayerStep - 1));
  const activeForwardCache = backpropInfo.forwardCaches[activeForwardIdx];
  const activeForwardLayer = layers[activeForwardIdx];
  const isBackwardHighlighted = mode === 'backprop' && bpPhase === 'backward';
  const inspectCache = backpropInfo.forwardCaches[inspectLayerIdx];
  const inspectGrad = backpropInfo.gradientCaches[inspectLayerIdx];

  return (
    <LabShell
      title={title}
      subtitle={`Architecture [2 → ${hiddenSizes.join(' → ')} → 1] · ${paramCounts.total} trainable parameters · ${paramCounts.macs} MACs/sample`}
      selectedComponent={`L${selectedNode.layer}·N${selectedNode.neuron}`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[var(--ink-2)]">
            <span>
              Sample Loss ({lossType.toUpperCase()}):{' '}
              <strong className="text-[var(--ink)]">{backpropInfo.loss.toFixed(4)}</strong>
            </span>
            <span>
              ŷ = <strong className="text-[var(--teal)]">{backpropInfo.prediction.toFixed(4)}</strong>
            </span>
            <span>
              Target y = <strong className="text-[var(--ink)]">{sampleTarget.toFixed(1)}</strong>
            </span>
            <span>
              ‖∇W‖₂ = <strong className="text-[var(--amber)]">{backpropInfo.gradNorm.toFixed(4)}</strong>
            </span>
            {prevLossBeforeUpdate !== null && (
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--emerald)]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {prevLossBeforeUpdate.toFixed(4)} → {backpropInfo.loss.toFixed(4)}
              </span>
            )}
          </div>
          {mode === 'network-builder' ? (
            <span className="font-mono tabular-nums font-semibold text-[var(--teal)]">
              Epoch {epoch} · Val Acc {(metrics.valAcc * 100).toFixed(1)}%
            </span>
          ) : (
            <span className="font-mono tabular-nums text-[var(--muted)]">
              Grad check ({fullGradCheck.checkedWeights}w): max |Δ| ={' '}
              <strong className="text-[var(--emerald)]">
                {fullGradCheck.maxAbsError.toExponential(1)}
              </strong>
            </span>
          )}
        </div>
      }
      visualView={
        <div className="space-y-4">
          <div
            className={`grid grid-cols-1 ${
              mode === 'network-builder' ? 'lg:grid-cols-12' : ''
            } gap-4 items-center`}
          >
            {/* Computational Graph SVG */}
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className={`${
                mode === 'network-builder' ? 'lg:col-span-7' : ''
              } w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]`}
            >
              <defs>
                <marker
                  id="fwd-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--teal)" />
                </marker>
                <marker
                  id="bwd-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--amber)" />
                </marker>
              </defs>

              {/* Layer Headers */}
              {layerPositions.map((nodes, lIdx) => {
                const lx = nodes[0]?.x ?? 50;
                const isLast = lIdx === layerPositions.length - 1;
                const layerObj = lIdx > 0 ? layers[lIdx - 1] : null;
                const headerLabel =
                  lIdx === 0
                    ? 'Input a[0]'
                    : isLast
                      ? `Output (${layerObj?.activation})`
                      : `H${lIdx} (${layerObj?.activation})`;
                const isActiveStage =
                  mode === 'forward-prop'
                    ? lIdx === activeLayerStep
                    : selectedNode.layer === lIdx;

                return (
                  <text
                    key={`hdr-${lIdx}`}
                    x={lx}
                    y={19}
                    textAnchor="middle"
                    style={{
                      fill: isActiveStage ? 'var(--teal)' : 'var(--muted)',
                    }}
                    className="text-[10px] font-mono font-bold select-none"
                  >
                    {headerLabel}
                  </text>
                );
              })}

              {/* Edges */}
              {layers.map((layer, lIdx) =>
                layer.weights.map((row, outIdx) =>
                  row.map((w, inIdx) => {
                    const p1 = layerPositions[lIdx][inIdx];
                    const p2 = layerPositions[lIdx + 1][outIdx];
                    const gradVal = backpropInfo.gradientCaches[lIdx]?.dL_dW[outIdx]?.[inIdx] ?? 0;
                    const activeStepVisible = lIdx < activeLayerStep;
                    const isFocusedEdge =
                      selectedNode.layer === lIdx + 1 && selectedNode.neuron === outIdx;

                    const strokeColor = isBackwardHighlighted
                      ? Math.abs(gradVal) > 0.02
                        ? 'var(--amber)'
                        : 'var(--muted-2)'
                      : w >= 0
                        ? 'var(--teal)'
                        : 'var(--amber)';

                    const xFrom = isBackwardHighlighted ? p2.x - 17 : p1.x + 17;
                    const xTo = isBackwardHighlighted ? p1.x + 17 : p2.x - 17;
                    const yFrom = isBackwardHighlighted ? p2.y : p1.y;
                    const yTo = isBackwardHighlighted ? p1.y : p2.y;

                    return (
                      <g
                        key={`${lIdx}-${outIdx}-${inIdx}`}
                        onClick={() => setSelectedNode({ layer: lIdx + 1, neuron: outIdx })}
                        className="cursor-pointer"
                      >
                        <line
                          x1={xFrom}
                          y1={yFrom}
                          x2={xTo}
                          y2={yTo}
                          stroke="transparent"
                          strokeWidth={10}
                        />
                        <line
                          x1={xFrom}
                          y1={yFrom}
                          x2={xTo}
                          y2={yTo}
                          stroke={strokeColor}
                          strokeOpacity={
                            activeStepVisible
                              ? isFocusedEdge
                                ? 0.95
                                : Math.min(0.85, 0.25 + Math.abs(w) * 0.32)
                              : 0.14
                          }
                          strokeWidth={
                            isFocusedEdge
                              ? Math.max(2, Math.min(4.5, Math.abs(w) * 1.6))
                              : Math.max(1, Math.min(3.5, Math.abs(w) * 1.2))
                          }
                          strokeDasharray={isBackwardHighlighted ? '4 3' : undefined}
                          markerEnd={
                            isBackwardHighlighted && Math.abs(gradVal) > 0.015
                              ? 'url(#bwd-arrow)'
                              : mode === 'forward-prop' &&
                                  lIdx === activeLayerStep - 1 &&
                                  isFocusedEdge
                                ? 'url(#fwd-arrow)'
                                : undefined
                          }
                        />
                      </g>
                    );
                  })
                )
              )}

              {/* Nodes */}
              {layerPositions.map((nodes, lIdx) =>
                nodes.map((pos, nIdx) => {
                  const isInput = lIdx === 0;
                  const val = isInput
                    ? nIdx === 0
                      ? sampleX1
                      : sampleX2
                    : backpropInfo.forwardCaches[lIdx - 1]?.a[nIdx] ?? 0;
                  const deltaVal = !isInput
                    ? backpropInfo.gradientCaches[lIdx - 1]?.dL_dz[nIdx] ?? 0
                    : 0;
                  const isSelected = selectedNode.layer === lIdx && selectedNode.neuron === nIdx;
                  const computed = lIdx <= activeLayerStep;

                  const displayValue =
                    isBackwardHighlighted && !isInput
                      ? deltaVal.toFixed(2)
                      : computed
                        ? val.toFixed(2)
                        : '—';

                  return (
                    <g
                      key={`n-${lIdx}-${nIdx}`}
                      onClick={() => setSelectedNode({ layer: lIdx, neuron: nIdx })}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={17}
                        fill="var(--sheet)"
                        stroke={
                          isSelected
                            ? 'var(--ink)'
                            : isBackwardHighlighted && !isInput
                              ? 'var(--amber)'
                              : computed
                                ? 'var(--teal)'
                                : 'var(--line-strong)'
                        }
                        strokeWidth={isSelected ? 2.8 : 1.5}
                      />
                      <text
                        x={pos.x}
                        y={pos.y + 3.5}
                        textAnchor="middle"
                        style={{
                          fill:
                            isBackwardHighlighted && !isInput
                              ? 'var(--amber)'
                              : 'var(--ink)',
                        }}
                        className="text-[9.5px] font-mono font-bold select-none tabular-nums"
                      >
                        {displayValue}
                      </text>
                      {isBackwardHighlighted && !isInput && (
                        <text
                          x={pos.x}
                          y={pos.y + 27}
                          textAnchor="middle"
                          style={{ fill: 'var(--muted)' }}
                          className="text-[8px] font-mono select-none"
                        >
                          δ[{lIdx},{nIdx}]
                        </text>
                      )}
                    </g>
                  );
                })
              )}
            </svg>

            {/* 2D Decision Boundary Canvas in Network Builder Mode */}
            {mode === 'network-builder' && (
              <div className="lg:col-span-5 space-y-2">
                <svg
                  viewBox="0 0 196 196"
                  className="w-full max-w-[230px] mx-auto border border-[var(--line-strong)] rounded-xl overflow-hidden bg-[var(--paper)]"
                >
                  {boundaryCells.map((cell, idx) => {
                    const size = 196 / 14;
                    const fill =
                      cell.prob >= 0.5
                        ? `rgba(29, 112, 102, ${(cell.prob - 0.5) * 0.75 + 0.1})`
                        : `rgba(184, 96, 47, ${(0.5 - cell.prob) * 0.75 + 0.1})`;
                    return (
                      <rect
                        key={idx}
                        x={cell.x * size}
                        y={cell.y * size}
                        width={size + 0.5}
                        height={size + 0.5}
                        fill={fill}
                      />
                    );
                  })}
                  {points.map((pt, idx) => {
                    const px = ((pt.x[0] + 1.1) / 2.2) * 196;
                    const py = ((1.1 - pt.x[1]) / 2.2) * 196;
                    return (
                      <circle
                        key={idx}
                        cx={px}
                        cy={py}
                        r={pt.split === 'val' ? 3.8 : 3.0}
                        fill={pt.y === 1 ? 'var(--teal)' : 'var(--amber)'}
                        stroke="var(--sheet)"
                        strokeWidth={pt.split === 'val' ? 1.3 : 0.7}
                      />
                    );
                  })}
                </svg>
                <div className="text-[11px] font-mono tabular-nums text-center text-[var(--muted)]">
                  Train Loss: <strong className="text-[var(--ink)]">{metrics.trainLoss.toFixed(4)}</strong> · Val Loss:{' '}
                  <strong className="text-[var(--ink)]">{metrics.valLoss.toFixed(4)}</strong>
                </div>
              </div>
            )}
          </div>

          {/* Forward Propagation Matrix Multiplication Trace Strip */}
          {mode === 'forward-prop' && (
            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  {activeLayerStep === 0
                    ? 'Input Layer a[0] Ready (Click Step Forward to compute Layer 1)'
                    : `Active Stage · Layer ${activeLayerStep}: z[${activeLayerStep}] = W[${activeLayerStep}]·a[${activeLayerStep - 1}] + b[${activeLayerStep}]`}
                </span>
                <span className="font-mono text-[11px] text-[var(--teal)]">
                  {activeLayerStep === 0
                    ? `a[0] = [${sampleX1.toFixed(2)}, ${sampleX2.toFixed(2)}]`
                    : `Activation: ${activeForwardLayer?.activation}`}
                </span>
              </div>

              {activeLayerStep > 0 && activeForwardCache && activeForwardLayer && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                  {activeForwardCache.z.map((zVal, nIdx) => {
                    const prods = activeForwardCache.products[nIdx] ?? [];
                    const biasVal = activeForwardLayer.biases[nIdx] ?? 0;
                    const actVal = activeForwardCache.a[nIdx] ?? 0;
                    return (
                      <div
                        key={nIdx}
                        onClick={() => setSelectedNode({ layer: activeLayerStep, neuron: nIdx })}
                        className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          selectedNode.layer === activeLayerStep && selectedNode.neuron === nIdx
                            ? 'bg-[var(--sheet)] border-[var(--ink)]'
                            : 'bg-[var(--paper)] border-[var(--line)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[var(--ink)] font-semibold">
                          <span>Neuron {nIdx}</span>
                          <span className="text-[var(--teal)]">
                            z={zVal.toFixed(3)} → a={actVal.toFixed(3)}
                          </span>
                        </div>
                        <div className="text-[var(--muted)] mt-1 truncate">
                          {prods.map((p, j) => `${p >= 0 && j > 0 ? '+' : ''}${p.toFixed(2)}`).join(' ')}{' '}
                          {biasVal >= 0 ? `+ ${biasVal.toFixed(2)}` : `- ${Math.abs(biasVal).toFixed(2)}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Backpropagation Per-Layer Gradient Flow Diagnostics */}
          {mode === 'backprop' && (
            <div className="studio-card-inset p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[var(--ink)]">
                  Backpropagation Gradient Flow &amp; Local Derivatives (‖∇W‖₂)
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  Loss derivative ∂L/∂ŷ ={' '}
                  <strong className="text-[var(--amber)]">
                    {LOSSES[lossType].gradient(backpropInfo.prediction, sampleTarget).toFixed(4)}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {gradFlowStats.map((stat) => {
                  const pct = Math.min(100, Math.round(stat.weightGradNorm * 140));
                  return (
                    <div
                      key={stat.layerIndex}
                      className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] text-[11px] font-mono tabular-nums space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--ink)]">
                          Layer {stat.layerIndex + 1} ({layers[stat.layerIndex]?.activation})
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            stat.status === 'healthy'
                              ? 'text-[var(--emerald)]'
                              : 'text-[var(--amber)]'
                          }`}
                        >
                          {stat.status === 'healthy' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {stat.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[var(--card-2)] border border-[var(--line)] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            stat.status === 'healthy' ? 'bg-[var(--teal)]' : 'bg-[var(--amber)]'
                          }`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[var(--muted)]">
                        <span>‖∇W‖₂={stat.weightGradNorm.toFixed(4)}</span>
                        <span>mean |f&apos;(z)|={stat.meanLocalDeriv.toFixed(3)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stepper Controls Bar for Forward & Backprop modes */}
          {mode !== 'network-builder' && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line)]">
              {mode === 'forward-prop' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerStep(0);
                      onValidationPass?.('exploration-complete');
                    }}
                    className="btn-studio px-3 py-1.5 text-xs font-medium"
                  >
                    Reset to Input a[0]
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerStep((s) => Math.min(layers.length, s + 1));
                      onValidationPass?.('exploration-complete');
                    }}
                    className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <StepForward className="w-3.5 h-3.5" />
                    Step Forward Layer ({activeLayerStep}/{layers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerStep(layers.length);
                      onValidationPass?.('exploration-complete');
                    }}
                    className="btn-studio inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                  >
                    Run Full Pass
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBpPhase('forward');
                      setActiveLayerStep(layers.length);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      bpPhase === 'forward'
                        ? 'bg-[var(--teal-soft)] border-[var(--teal)] text-[var(--ink)]'
                        : 'btn-studio'
                    }`}
                  >
                    1. Forward Pass
                  </button>
                  <button
                    type="button"
                    onClick={() => setBpPhase('loss')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      bpPhase === 'loss'
                        ? 'bg-[var(--sand-soft)] border-[var(--sand)] text-[var(--ink)]'
                        : 'btn-studio'
                    }`}
                  >
                    2. Loss L = {backpropInfo.loss.toFixed(3)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBpPhase('backward')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      bpPhase === 'backward'
                        ? 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--ink)]'
                        : 'btn-studio'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    3. Propagate δ Backward
                  </button>
                  <button
                    type="button"
                    onClick={handleBackpropUpdate}
                    className="btn-pop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    4. Update Weights (w − η∇)
                  </button>
                </>
              )}
            </div>
          )}

          {showEmbeddedPerfMetrics && (
            <PerformanceMetricsDashboard
              layers={perfLayers}
              topologyLabel={`[${layers[0]?.inSize ?? 2}, ${layers.map((l) => l.outSize).join(', ')}]`}
              defaultBatchSize={mode === 'network-builder' ? 16 : 1}
            />
          )}
        </div>
      }
      mathematicalView={
        <div className="space-y-3 font-mono text-xs tabular-nums">
          <div className="studio-card-inset p-4 space-y-1.5 text-[var(--ink-2)]">
            <div className="font-display font-bold text-[var(--ink)]">
              Forward Equation · Layer {inspectLayerIdx + 1} · Neuron {inspectNeuronIdx} ({layers[inspectLayerIdx]?.activation})
            </div>
            <div>
              a[{inspectLayerIdx}] = [{inspectCache?.inputA.map((v) => v.toFixed(3)).join(', ')}]
            </div>
            <div>
              W[{inspectLayerIdx + 1}][{inspectNeuronIdx}] = [
              {layers[inspectLayerIdx]?.weights[inspectNeuronIdx]?.map((v) => v.toFixed(3)).join(', ')}]
              {' · '}b = {layers[inspectLayerIdx]?.biases[inspectNeuronIdx]?.toFixed(3)}
            </div>
            <div className="text-[var(--ink)]">
              z = W·a_prev + b = <strong>{inspectCache?.z[inspectNeuronIdx]?.toFixed(4)}</strong>
              {' → '}a = f(z) = <strong className="text-[var(--teal)]">{inspectCache?.a[inspectNeuronIdx]?.toFixed(4)}</strong>
            </div>
          </div>

          <div className="studio-card-inset p-4 space-y-1.5 text-[var(--ink-2)]">
            <div className="font-display font-bold text-[var(--amber)]">
              Chain Rule Backpropagation Trace
            </div>
            <div>∂L/∂a = {inspectGrad?.dL_da[inspectNeuronIdx]?.toFixed(5)}</div>
            <div>∂a/∂z = f&apos;(z) = {inspectGrad?.da_dz[inspectNeuronIdx]?.toFixed(5)}</div>
            <div className="text-[var(--ink)]">
              δ = ∂L/∂z = (∂L/∂a)(∂a/∂z) ={' '}
              <strong className="text-[var(--amber)]">
                {inspectGrad?.dL_dz[inspectNeuronIdx]?.toFixed(5)}
              </strong>
            </div>
            <div>
              ∂L/∂W_row = δ · a[{inspectLayerIdx}] = [
              {inspectGrad?.dL_dW[inspectNeuronIdx]?.map((v) => v.toFixed(4)).join(', ')}]
            </div>
          </div>

          <div className="studio-card-inset p-4 space-y-1 text-[var(--ink-2)]">
            <div className="font-display font-bold text-[var(--emerald)]">
              Finite-Difference Gradient Verification (ε = 1e-4)
            </div>
            <div>Selected w₀ Analytical ∂L/∂w₀: {gradCheck.analytical.toFixed(7)}</div>
            <div>Selected w₀ Numerical (L(w+ε) − L(w−ε)) / 2ε: {gradCheck.numerical.toFixed(7)}</div>
            <div className="text-[var(--ink)]">
              Selected Weight Error: <strong>{gradCheck.absDiff.toExponential(2)}</strong> · Full-Network Max Error ({fullGradCheck.checkedWeights} weights):{' '}
              <strong className="text-[var(--emerald)]">
                {fullGradCheck.maxAbsError.toExponential(2)} ({fullGradCheck.passed ? 'PASS' : 'CHECK'})
              </strong>
            </div>
          </div>
        </div>
      }
      computationalView={
        <div className="space-y-3 font-mono text-xs tabular-nums">
          {layers.map((layer, idx) => {
            const stat = gradFlowStats[idx];
            const layerParams = layer.inSize * layer.outSize + layer.outSize;
            const macs = layer.inSize * layer.outSize;
            return (
              <div
                key={idx}
                className="studio-card-inset p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="text-[var(--ink)]">
                  <strong>Layer {idx + 1}</strong> ({layer.inSize} → {layer.outSize}, {layer.activation})
                </div>
                <div className="text-[var(--muted)]">
                  W: ({layer.outSize}×{layer.inSize}) · b: ({layer.outSize},) · {layerParams} params · {macs} MACs · ‖∇W‖₂={stat?.weightGradNorm.toFixed(3)}
                </div>
              </div>
            );
          })}
        </div>
      }
      controls={
        <div className="space-y-3.5">
          {mode === 'network-builder' && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsTraining((t) => !t)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold ${
                    isTraining
                      ? 'btn-studio border-[var(--amber)] text-[var(--amber)]'
                      : 'btn-pop'
                  }`}
                >
                  {isTraining ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isTraining ? 'Pause Training' : 'Train Network'}
                </button>
                <button
                  type="button"
                  onClick={() => rebuildNetwork(hiddenSizes, hiddenAct)}
                  className="btn-studio p-2"
                  title="Reset weights"
                  aria-label="Reset weights"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDatasetId('xor');
                    setHiddenSizes([4]);
                    setHiddenAct('tanh');
                    setLearningRate(0.08);
                    setLossType('bce');
                    rebuildNetwork([4], 'tanh', 42);
                  }}
                  className="btn-studio px-2 py-1.5 text-[11px] font-semibold"
                >
                  Minimal XOR [2,4,1]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDatasetId('moons');
                    setHiddenSizes([6, 6]);
                    setHiddenAct('tanh');
                    setLearningRate(0.08);
                    setLossType('bce');
                    rebuildNetwork([6, 6], 'tanh', 77);
                  }}
                  className="btn-studio px-2 py-1.5 text-[11px] font-semibold"
                >
                  Moons [2,6,6,1]
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">Dataset</label>
                <select
                  value={datasetId}
                  onChange={(e) => {
                    setDatasetId(e.target.value as DatasetId);
                    setEpoch(0);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                >
                  <option value="xor">XOR Quadrants</option>
                  <option value="circle">Concentric Circle</option>
                  <option value="moons">Two Moons</option>
                  <option value="spiral">Intertwined Spiral</option>
                  <option value="linear">Linearly Separable</option>
                </select>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--line)]">
                <div className="flex items-center justify-between text-xs text-[var(--ink)]">
                  <span className="font-semibold">Hidden Layers ({hiddenSizes.length})</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={hiddenSizes.length >= 4}
                      onClick={() => {
                        const next = [...hiddenSizes, 3];
                        setHiddenSizes(next);
                        rebuildNetwork(next, hiddenAct);
                      }}
                      className="btn-studio p-1 disabled:opacity-40"
                      aria-label="Add hidden layer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={hiddenSizes.length <= 1}
                      onClick={() => {
                        const next = hiddenSizes.slice(0, -1);
                        setHiddenSizes(next);
                        rebuildNetwork(next, hiddenAct);
                      }}
                      className="btn-studio p-1 disabled:opacity-40"
                      aria-label="Remove hidden layer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                {hiddenSizes.map((sz, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted)]">Hidden Layer {idx + 1}</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums text-[var(--ink)]">
                      <button
                        type="button"
                        disabled={sz <= 1}
                        onClick={() => {
                          const next = hiddenSizes.map((v, i) => (i === idx ? v - 1 : v));
                          setHiddenSizes(next);
                          rebuildNetwork(next, hiddenAct);
                        }}
                        className="btn-studio px-2 py-0.5 disabled:opacity-40"
                      >
                        -
                      </button>
                      <span className="w-4 text-center">{sz}</span>
                      <button
                        type="button"
                        disabled={sz >= 8}
                        onClick={() => {
                          const next = hiddenSizes.map((v, i) => (i === idx ? v + 1 : v));
                          setHiddenSizes(next);
                          rebuildNetwork(next, hiddenAct);
                        }}
                        className="btn-studio px-2 py-0.5 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {mode !== 'network-builder' && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Network Depth ({layers.length} layers)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = [3, 2];
                    setHiddenSizes(next);
                    rebuildNetwork(next, hiddenAct);
                  }}
                  className="btn-studio px-2 py-1 text-[11px] font-mono"
                >
                  [2,3,2,1]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = [2];
                    setHiddenSizes(next);
                    rebuildNetwork(next, hiddenAct);
                  }}
                  className="btn-studio px-2 py-1 text-[11px] font-mono"
                >
                  [2,2,1]
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Hidden Activation
            </label>
            <select
              value={hiddenAct}
              onChange={(e) => {
                const act = e.target.value as ActivationType;
                setHiddenAct(act);
                rebuildNetwork(hiddenSizes, act);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              <option value="tanh">Tanh</option>
              <option value="relu">ReLU</option>
              <option value="leaky_relu">Leaky ReLU</option>
              <option value="sigmoid">Sigmoid</option>
              <option value="gelu">GELU</option>
            </select>
          </div>

          <SliderRow
            label="Learning Rate η"
            value={learningRate}
            min={0.01}
            max={1.0}
            step={0.02}
            onChange={setLearningRate}
          />
          <SliderRow
            label="Probe Input x₁"
            value={sampleX1}
            min={-1}
            max={1}
            step={0.1}
            onChange={setSampleX1}
          />
          <SliderRow
            label="Probe Input x₂"
            value={sampleX2}
            min={-1}
            max={1}
            step={0.1}
            onChange={setSampleX2}
          />

          {mode === 'backprop' && (
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="font-medium text-[var(--ink-2)]">Target Label y</span>
              <div className="flex gap-1.5">
                {[0, 1].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSampleTarget(t)}
                    className={`px-3 py-1 font-mono text-xs ${
                      sampleTarget === t ? 'btn-pop' : 'btn-studio'
                    }`}
                  >
                    y={t}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-bold text-[var(--ink)]">
                Edit Weights · L{inspectLayerIdx + 1}·N{inspectNeuronIdx}
              </span>
              <span className="font-mono text-[11px] text-[var(--teal)] tabular-nums">
                a={inspectCache?.a[inspectNeuronIdx]?.toFixed(3)}
              </span>
            </div>
            {(layers[inspectLayerIdx]?.weights[inspectNeuronIdx] ?? []).map((wVal, inIdx) => (
              <div key={`w-edit-${inspectLayerIdx}-${inspectNeuronIdx}-${inIdx}`} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-[var(--ink-2)]">
                    w[{inspectLayerIdx + 1},{inspectNeuronIdx},{inIdx}]
                    {mode === 'backprop' && (
                      <span className="text-[var(--amber)] ml-1.5">
                        ∇={(inspectGrad?.dL_dW[inspectNeuronIdx]?.[inIdx] ?? 0).toFixed(3)}
                      </span>
                    )}
                  </span>
                  <input
                    type="number"
                    min={-5}
                    max={5}
                    step={0.1}
                    value={Number(wVal.toFixed(2))}
                    onChange={(e) => updateSelectedWeight(inIdx, parseFloat(e.target.value))}
                    aria-label={`Weight w[${inspectLayerIdx + 1},${inspectNeuronIdx},${inIdx}]`}
                    className="w-16 px-1.5 py-0.5 text-right text-[11px] font-mono tabular-nums rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                  />
                </div>
                <input
                  type="range"
                  min={-4}
                  max={4}
                  step={0.1}
                  value={Math.max(-4, Math.min(4, wVal))}
                  onChange={(e) => updateSelectedWeight(inIdx, parseFloat(e.target.value))}
                  className="w-full accent-[var(--teal)] cursor-pointer"
                />
              </div>
            ))}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-[var(--ink-2)]">
                  b[{inspectLayerIdx + 1},{inspectNeuronIdx}]
                </span>
                <input
                  type="number"
                  min={-5}
                  max={5}
                  step={0.1}
                  value={Number((layers[inspectLayerIdx]?.biases[inspectNeuronIdx] ?? 0).toFixed(2))}
                  onChange={(e) => updateSelectedBias(parseFloat(e.target.value))}
                  aria-label={`Bias b[${inspectLayerIdx + 1},${inspectNeuronIdx}]`}
                  className="w-16 px-1.5 py-0.5 text-right text-[11px] font-mono tabular-nums rounded border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
                />
              </div>
              <input
                type="range"
                min={-4}
                max={4}
                step={0.1}
                value={Math.max(-4, Math.min(4, layers[inspectLayerIdx]?.biases[inspectNeuronIdx] ?? 0))}
                onChange={(e) => updateSelectedBias(parseFloat(e.target.value))}
                className="w-full accent-[var(--amber)] cursor-pointer"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-2)] mb-1">
              Loss Objective
            </label>
            <select
              value={lossType}
              onChange={(e) => setLossType(e.target.value as LossType)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)]"
            >
              <option value="mse">Mean Squared Error (MSE)</option>
              <option value="bce">Binary Cross-Entropy (BCE)</option>
              <option value="huber">Huber Loss</option>
            </select>
          </div>
        </div>
      }
    />
  );
};
