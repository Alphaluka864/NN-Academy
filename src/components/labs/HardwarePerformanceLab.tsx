import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  HARDWARE_TARGETS,
  HardwareTargetId,
  analyzeHardwareDeployment,
} from '../../engine/advancedEngineering';
import { SimulationSnapshot } from '../../types/academy';
import { Cpu, HardDrive, Zap, Gauge, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface HardwareLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (type: 'systems-latency-budget' | 'exploration-complete') => void;
}

export const HardwarePerformanceLab: React.FC<HardwareLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [hardwareId, setHardwareId] = useState<HardwareTargetId>('a100-gpu');
  const [layers, setLayers] = useState(12);
  const [hiddenWidth, setHiddenWidth] = useState(768);
  const [seqLength, setSeqLength] = useState(512);
  const [batchSize, setBatchSize] = useState(8);
  const [precision, setPrecision] = useState<'fp32' | 'fp16' | 'int8' | 'int4'>('fp16');
  const [pruningRatio, setPruningRatio] = useState(0.1);
  const [loraRank, setLoraRank] = useState(16);
  const [latencyBudgetMs, setLatencyBudgetMs] = useState(50);

  const report = useMemo(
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
    [hardwareId, layers, hiddenWidth, seqLength, batchSize, precision, pruningRatio, loraRank, latencyBudgetMs]
  );

  useEffect(() => {
    if (report.fitsBudget && report.fitsVramCap) {
      onValidationPass?.('systems-latency-budget');
    }
  }, [report, onValidationPass]);

  useEffect(() => {
    const keepRatio = Math.max(0.1, 1 - pruningRatio);
    const hwLayers = Array.from({ length: layers }, (_, idx) => ({
      id: `hw-l${idx + 1}`,
      label: `Block L${idx + 1}`,
      inFeatures: hiddenWidth,
      outFeatures: hiddenWidth,
      activation: 'gelu' as const,
      residual: true,
      connections: Math.round(hiddenWidth * hiddenWidth * keepRatio),
    }));
    onSnapshotChange({
      labId: 'hardware-lab',
      title: 'Hardware & Performance Engineering Laboratory',
      selectedComponent: `${report.hardware.name} (${precision.toUpperCase()})`,
      summaryMetrics: {
        Latency: `${report.estimatedLatencyMs.toFixed(1)}ms`,
        Throughput: `${report.throughputSamplesPerSec.toFixed(0)} req/s`,
        VRAM: `${report.baseProfile.totalMemoryMB.toFixed(0)} MB`,
        Bottleneck: report.bottleneck,
      },
      architectureLayers: hwLayers,
      architectureTopology: `${layers}L × d=${hiddenWidth}${pruningRatio > 0 ? ` (${Math.round(pruningRatio * 100)}% pruned)` : ''}`,
    });
  }, [report, precision, layers, hiddenWidth, pruningRatio, onSnapshotChange]);

  const handleReset = () => {
    setHardwareId('a100-gpu');
    setLayers(12);
    setHiddenWidth(768);
    setSeqLength(512);
    setBatchSize(8);
    setPrecision('fp16');
    setPruningRatio(0.1);
    setLoraRank(16);
    setLatencyBudgetMs(50);
  };

  return (
    <LabShell
      title="Level 13 · Hardware & Performance Engineering Laboratory"
      subtitle="Analyze GPU VRAM capacity, FLOPs arithmetic intensity, batching latency trade-offs, and quantization performance walls"
      selectedComponent={`${report.hardware.name} · ${precision.toUpperCase()}`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            Execution state: <strong className={report.bottleneck === 'memory-bound' ? 'text-[var(--amber)]' : 'text-[var(--teal)]'}>{report.bottleneck.toUpperCase()}</strong> (Arithmetic Intensity: {report.arithmeticIntensity.toFixed(1)} FLOPs/byte)
          </span>
          <span className="font-mono tabular-nums text-[var(--emerald)] font-semibold">
            {report.estimatedLatencyMs <= latencyBudgetMs ? '✓ Within Latency Budget' : '⚠ Exceeds Latency Budget'}
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          {/* Hardware Performance Dashboard Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="studio-card-inset p-3 space-y-1">
              <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-[var(--teal)]" /> Inference Latency
              </div>
              <div className="text-lg font-mono font-extrabold text-[var(--ink)]">
                {report.estimatedLatencyMs.toFixed(1)} <span className="text-xs font-normal">ms</span>
              </div>
              <div className="text-[10px] text-[var(--muted)]">Target budget: ≤ {latencyBudgetMs}ms</div>
            </div>

            <div className="studio-card-inset p-3 space-y-1">
              <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-[var(--amber)]" /> Throughput
              </div>
              <div className="text-lg font-mono font-extrabold text-[var(--teal)]">
                {report.throughputSamplesPerSec.toFixed(0)} <span className="text-xs font-normal">req/s</span>
              </div>
              <div className="text-[10px] text-[var(--muted)]">Batch size {batchSize}</div>
            </div>

            <div className="studio-card-inset p-3 space-y-1">
              <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-1">
                <HardDrive className="w-3.5 h-3.5 text-[var(--emerald)]" /> Total VRAM Footprint
              </div>
              <div className="text-lg font-mono font-extrabold text-[var(--ink)]">
                {report.baseProfile.totalMemoryMB.toFixed(0)} <span className="text-xs font-normal">MB</span>
              </div>
              <div className="text-[10px] text-[var(--muted)]">Cap: {report.hardware.vramCapMB} MB</div>
            </div>

            <div className="studio-card-inset p-3 space-y-1">
              <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-[var(--indigo)]" /> Compute FLOPs
              </div>
              <div className="text-lg font-mono font-extrabold text-[var(--indigo)]">
                {report.baseProfile.flopsGiga.toFixed(2)} <span className="text-xs font-normal">GFLOP</span>
              </div>
              <div className="text-[10px] text-[var(--muted)]">Precision: {precision.toUpperCase()}</div>
            </div>
          </div>

          {/* VRAM Breakdown Visualizer */}
          <div className="studio-card p-4 space-y-3">
            <div className="text-xs font-display font-bold text-[var(--ink)]">
              VRAM Allocation Breakdown (Weights vs Activations vs KV-Cache)
            </div>
            <div className="space-y-2 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ink-2)]">Weights ({precision.toUpperCase()}):</span>
                <span className="font-bold">{report.weightsMB.toFixed(1)} MB</span>
              </div>
              <div className="w-full bg-[var(--line)] h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[var(--teal)] h-full"
                  style={{ width: `${Math.min(100, (report.weightsMB / report.hardware.vramCapMB) * 100)}%` }}
                />
              </div>

              <div className="flex justify-between pt-1">
                <span className="text-[var(--ink-2)]">KV Cache (SeqLen {seqLength}):</span>
                <span className="font-bold">{report.kvCacheMB.toFixed(1)} MB</span>
              </div>
              <div className="w-full bg-[var(--line)] h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[var(--amber)] h-full"
                  style={{ width: `${Math.min(100, (report.kvCacheMB / report.hardware.vramCapMB) * 100)}%` }}
                />
              </div>

              <div className="flex justify-between pt-1">
                <span className="text-[var(--ink-2)]">Activations &amp; Grad Buffer:</span>
                <span className="font-bold">{report.activationsAndOptMB.toFixed(1)} MB</span>
              </div>
              <div className="w-full bg-[var(--line)] h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[var(--emerald)] h-full"
                  style={{ width: `${Math.min(100, (report.activationsAndOptMB / report.hardware.vramCapMB) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2.5 text-[var(--ink)] tabular-nums">
          <div className="text-xs text-[var(--muted)] mb-1">Hardware Roofline &amp; Arithmetic Intensity Formulas</div>
          <div>1. Arithmetic Intensity = Total FLOPs / Total Bytes Moved = <strong className="text-[var(--teal)]">{report.arithmeticIntensity.toFixed(2)} FLOP/byte</strong></div>
          <div>2. Hardware Ridge Point = Peak FLOP/s / Memory Bandwidth = <strong>{report.ridgePoint.toFixed(2)} FLOP/byte</strong></div>
          <div>3. Execution Wall: {report.bottleneck === 'memory-bound' ? 'Memory-Bound (Limited by DRAM bandwidth)' : 'Compute-Bound (Limited by Tensor Core TFLOPS)'}</div>
          <div>4. Quantization Fidelity Retention: <strong className="text-[var(--emerald)]">{report.fidelityRetentionPct.toFixed(1)}%</strong></div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-bold">
            Hardware Acceleration &amp; Quantization Engine
          </div>
          <div>Hardware Target: {report.hardware.name} (Bandwidth: {report.hardware.bandwidthGBs} GB/s, Peak: {report.hardware.peakTflopsFp16} TFLOPS)</div>
          <div>Batch Size Scaling: Batch size {batchSize} amortizes static kernel launch overheads and saturates memory controllers.</div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Hardware &amp; Precision Controls
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-xs"
            >
              Reset
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--ink-2)]">Hardware Accelerator</label>
            <select
              value={hardwareId}
              onChange={(e) => setHardwareId(e.target.value as HardwareTargetId)}
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
            >
              {Object.entries(HARDWARE_TARGETS).map(([k, h]) => (
                <option key={k} value={k}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--ink-2)]">Quantization Precision</label>
            <div className="grid grid-cols-4 gap-1.5 font-mono text-xs">
              {(['fp32', 'fp16', 'int8', 'int4'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrecision(p)}
                  className={`py-1.5 uppercase ${precision === p ? 'btn-pop' : 'btn-studio'}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <SliderRow label="Model Layers" value={layers} min={2} max={32} step={2} onChange={setLayers} />
          <SliderRow label="Hidden Width (d)" value={hiddenWidth} min={256} max={2048} step={128} onChange={setHiddenWidth} />
          <SliderRow label="Batch Size" value={batchSize} min={1} max={64} step={1} onChange={setBatchSize} />
          <SliderRow label="Sequence Length" value={seqLength} min={128} max={2048} step={128} onChange={setSeqLength} />
          <SliderRow label="Latency Budget (ms)" value={latencyBudgetMs} min={10} max={200} step={10} onChange={setLatencyBudgetMs} />
        </div>
      }
    />
  );
};
