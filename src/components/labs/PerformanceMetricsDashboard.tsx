import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, HardDrive, Layers, Activity, ChevronDown, ChevronUp } from 'lucide-react';
import {
  ArchitectureInput,
  PerformanceLayerInput,
  PrecisionFormat,
  computeArchitecturePerformanceMetrics,
  formatBytesReadable,
  formatCountCompact,
} from '../../engine/performanceMetrics';

interface PerformanceMetricsDashboardProps {
  layers?: PerformanceLayerInput[];
  architecture?: ArchitectureInput;
  topologyLabel?: string;
  defaultBatchSize?: number;
  title?: string;
  sourceLabel?: string;
  defaultShowBreakdown?: boolean;
}

export const PerformanceMetricsDashboard: React.FC<PerformanceMetricsDashboardProps> = ({
  layers,
  architecture,
  topologyLabel,
  defaultBatchSize = 16,
  title = 'Performance Metrics',
  sourceLabel,
  defaultShowBreakdown = true,
}) => {
  const [batchSize, setBatchSize] = useState<number>(defaultBatchSize);
  const [precision, setPrecision] = useState<PrecisionFormat>('fp32');
  const [showBreakdown, setShowBreakdown] = useState<boolean>(defaultShowBreakdown);

  useEffect(() => {
    setBatchSize(defaultBatchSize);
  }, [defaultBatchSize]);

  const resolvedInput: ArchitectureInput = useMemo(
    () => architecture ?? layers ?? [],
    [architecture, layers]
  );

  const summary = useMemo(
    () =>
      computeArchitecturePerformanceMetrics(resolvedInput, {
        batchSize,
        precision,
        topologyLabel,
      }),
    [resolvedInput, batchSize, precision, topologyLabel]
  );

  return (
    <section
      aria-label="Performance Metrics Dashboard"
      className="studio-card p-4 space-y-4"
    >
      {/* Header & Estimation Boundary Tag */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--teal)]" />
            <h3 className="font-display text-sm font-bold text-[var(--ink)]">{title}</h3>
            <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-[var(--teal-soft)] text-[var(--teal)]">
              {summary.estimationMethod}
            </span>
            {sourceLabel && (
              <span className="font-mono text-[10px] font-semibold text-[var(--violet)]">
                {sourceLabel}
              </span>
            )}
            <span className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
              {`${summary.topologyLabel} · ${summary.layerCount} Layers · ${summary.totalNeurons.toLocaleString()} Neurons · ${summary.totalConnections.toLocaleString()} Connections`}
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            Real-time analytical parse of current layers, neurons, and active connections (1 MAC = 2 FLOPs; activation memory = input + z &amp; a tensors).
          </p>
        </div>

        {/* Batch Size, Precision & Layer Breakdown Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-2)]">
            <span>Batch N=</span>
            <select
              aria-label="Performance metrics batch size"
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              className="px-2 py-1 rounded-md border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)] tabular-nums"
            >
              {[1, 8, 16, 20, 32, 64, 128].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <div className="inline-flex rounded-md border border-[var(--line-strong)] overflow-hidden bg-[var(--sheet)]">
            {(['fp32', 'fp16', 'int8'] as PrecisionFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setPrecision(fmt)}
                className={`px-2 py-1 font-mono text-[10px] font-bold uppercase transition-colors ${
                  precision === fmt
                    ? 'bg-[var(--pop-bg)] text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>

          {summary.layers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              className="btn-studio inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--ink-2)] whitespace-nowrap shrink-0"
            >
              {showBreakdown ? (
                <>
                  <ChevronUp className="w-3 h-3" />
                  Hide Breakdown
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" />
                  {`Layer Breakdown (${summary.layers.length})`}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 3 Primary Metric Cards: Theoretical FLOPs, Parameter Count, Activation Memory */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono tabular-nums">
        <div className="studio-card-inset p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-sans font-semibold text-[var(--muted)]">
            <span>Theoretical FLOPs (Per Pass)</span>
            <Cpu className="w-3.5 h-3.5 text-[var(--teal)]" />
          </div>
          <div className="text-xl font-bold text-[var(--ink)]">
            {`${formatCountCompact(summary.forwardFlopsBatch)} FLOPs`}
          </div>
          <div className="text-[11px] text-[var(--ink-2)]">
            {`${summary.forwardFlopsPerSample.toLocaleString()} / sample · ${summary.totalMacsPerSample.toLocaleString()} MACs`}
          </div>
          <div className="text-[10px] text-[var(--muted)]">
            {`Train step (fwd+bwd ~3×): ${formatCountCompact(summary.trainingStepFlopsBatch)} FLOPs`}
          </div>
        </div>

        <div className="studio-card-inset p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-sans font-semibold text-[var(--muted)]">
            <span>Parameter Count</span>
            <Layers className="w-3.5 h-3.5 text-[var(--violet)]" />
          </div>
          <div className="text-xl font-bold text-[var(--ink)]">
            {`${summary.totalParameters.toLocaleString()} params`}
          </div>
          <div className="text-[11px] text-[var(--ink-2)]">
            {`Weights: ${summary.totalWeights.toLocaleString()} · Biases: ${summary.totalBiases.toLocaleString()}`}
          </div>
          <div className="text-[10px] text-[var(--muted)]">
            {`Weights (${precision.toUpperCase()}): ${formatBytesReadable(summary.parameterMemoryBytes)} · ${summary.totalConnections.toLocaleString()} edges`}
          </div>
        </div>

        <div className="studio-card-inset p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-sans font-semibold text-[var(--muted)]">
            <span>Activation Memory Usage</span>
            <HardDrive className="w-3.5 h-3.5 text-[var(--amber)]" />
          </div>
          <div className="text-xl font-bold text-[var(--ink)]">
            {formatBytesReadable(summary.activationMemoryBytes)}
          </div>
          <div className="text-[11px] text-[var(--ink-2)]">
            {`Batch=${batchSize} (${precision.toUpperCase()}) · Input ${formatBytesReadable(summary.inputTensorBytesBatch)}`}
          </div>
          <div className="text-[10px] text-[var(--muted)]">
            {`Full Adam Train Mem: ${formatBytesReadable(summary.totalTrainingMemoryBytes)} · AI=${summary.arithmeticIntensityFlopsPerByte} F/B`}
          </div>
        </div>
      </div>

      {/* Per-Layer Breakdown Table */}
      {showBreakdown && summary.layers.length > 0 && (
        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-[11px] font-mono tabular-nums">
            <thead className="bg-[var(--paper-2)] text-[var(--muted)] border-b border-[var(--line)]">
              <tr>
                <th className="px-3 py-2 font-sans font-semibold">Layer</th>
                <th className="px-3 py-2 font-sans font-semibold">Shape &amp; Act</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Connections</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Params</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">{`FLOPs (N=${batchSize})`}</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Act Memory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)] bg-[var(--sheet)]">
              {summary.layers.map((layer) => (
                <tr key={layer.id}>
                  <td className="px-3 py-2 font-bold text-[var(--ink)]">{layer.label}</td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {`[${batchSize}, ${layer.inFeatures}] → [${batchSize}, ${layer.outFeatures}] · ${layer.activation}`}
                  </td>
                  <td className="px-3 py-2 text-right text-[var(--ink-2)]">
                    {layer.connections.toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span className="text-[var(--ink)]">{layer.totalParams.toLocaleString()}</span>
                    <span className="text-[var(--muted)]">{` (${layer.paramSharePct}%)`}</span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span className="text-[var(--teal)] font-semibold">
                      {formatCountCompact(layer.totalFlopsBatch)}
                    </span>
                    <span className="text-[var(--muted)]">{` (${layer.flopSharePct}%)`}</span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span className="text-[var(--amber)] font-semibold">
                      {formatBytesReadable(layer.activationBytesBatch)}
                    </span>
                    <span className="text-[var(--muted)]">{` (${layer.activationSharePct}%)`}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
