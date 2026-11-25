import React, { useState, useEffect, useMemo } from 'react';
import { LabShell } from './LabShell';
import { SliderRow } from './EcosystemAndMathLab';
import {
  LSTM_SEQUENCE_PRESETS,
  runLstmSequence,
  LstmStepState,
} from '../../engine/architectures';
import { SimulationSnapshot } from '../../types/academy';
import { Play, RotateCcw } from 'lucide-react';

interface LstmLabProps {
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (type: 'exploration-complete') => void;
}

export const LstmCellLab: React.FC<LstmLabProps> = ({
  onSnapshotChange,
  onValidationPass,
}) => {
  const [presetKey, setPresetKey] = useState<string>('sentence_1');
  const [preset, setPreset] = useState(LSTM_SEQUENCE_PRESETS.sentence_1);
  const [forgetBias, setForgetBias] = useState(1.0);
  const [inputWeight, setInputWeight] = useState(0.8);
  const [recurrentWeight, setRecurrentWeight] = useState(0.7);
  const [selectedStepIndex, setSelectedStepIndex] = useState(4); // default to 'cat'

  const states = useMemo(
    () => runLstmSequence(preset.inputs, preset.tokens, forgetBias, inputWeight, recurrentWeight),
    [preset, forgetBias, inputWeight, recurrentWeight]
  );

  const safeStepIdx = Math.min(selectedStepIndex, states.length - 1);
  const activeState = states[safeStepIdx] ?? states[0];

  useEffect(() => {
    onSnapshotChange({
      labId: 'lstm-lab',
      title: 'LSTM Cell Gating & Memory Highway Laboratory',
      selectedComponent: `Step ${activeState.step}: ${activeState.inputToken}`,
      summaryMetrics: {
        Token: activeState.inputToken,
        Forget_f: activeState.forgetGate.toFixed(2),
        Input_i: activeState.inputGate.toFixed(2),
        CellState_C: activeState.cellState.toFixed(2),
        Retention: `${activeState.memoryRetention}%`,
      },
    });
  }, [activeState, onSnapshotChange]);

  const handleSelectPreset = (key: string) => {
    setPresetKey(key);
    if (LSTM_SEQUENCE_PRESETS[key]) {
      setPreset(LSTM_SEQUENCE_PRESETS[key]);
      setSelectedStepIndex(0);
    }
  };

  const handleReset = () => {
    setForgetBias(1.0);
    setInputWeight(0.8);
    setRecurrentWeight(0.7);
    setSelectedStepIndex(0);
  };

  return (
    <LabShell
      title="Level 11B · LSTM (Long Short-Term Memory) Laboratory"
      subtitle="Inspect explicit Forget Gates, Input Gates, Cell State Highway, and Output Gates overcoming vanishing gradients"
      selectedComponent={`Token: ${activeState.inputToken} (f=${activeState.forgetGate.toFixed(2)}, C=${activeState.cellState.toFixed(2)})`}
      banner={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            Additive Cell State highway prevents exponential gradient decay through time.
          </span>
          <span className="font-mono tabular-nums text-[var(--emerald)] font-semibold">
            Gradient Retention: {activeState.memoryRetention}%
          </span>
        </div>
      }
      visualView={
        <div className="space-y-4">
          {/* LSTM Gating Architecture Diagram */}
          <div className="studio-card-inset p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-sm text-[var(--ink)]">
                LSTM Cell Internal Schematic (Step {activeState.step}: {activeState.inputToken})
              </span>
              <span className="font-mono text-xs text-[var(--teal)]">
                Recurrent Gated Memory Flow
              </span>
            </div>

            {/* SVG Gating Diagram */}
            <svg
              viewBox="0 0 600 240"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] select-none"
            >
              <defs>
                <marker
                  id="lstm-arrow"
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

              {/* Cell State Highway (Top horizontal line) */}
              <line x1="50" y1="50" x2="550" y2="50" stroke="var(--emerald)" strokeWidth={4} strokeDasharray="6,4" />
              <text x="470" y="38" className="text-[10px] font-mono fill-[var(--emerald)] font-bold">
                Cell State C = {activeState.cellState.toFixed(2)}
              </text>

              {/* Hidden State Flow (Bottom horizontal line) */}
              <line x1="50" y1="200" x2="550" y2="200" stroke="var(--teal)" strokeWidth={3} />
              <text x="460" y="215" className="text-[10px] font-mono fill-[var(--teal)] font-bold">
                Hidden State h = {activeState.hiddenState.toFixed(2)}
              </text>

              {/* Gate Boxes */}
              {/* Forget Gate */}
              <g transform="translate(130, 100)">
                <rect x="-35" y="-25" width="70" height="50" rx="8" fill="var(--sheet)" stroke="var(--amber)" strokeWidth="2" />
                <text x="0" y="-8" textAnchor="middle" className="text-[10px] font-mono font-bold fill-[var(--ink)]">
                  Forget Gate
                </text>
                <text x="0" y="10" textAnchor="middle" className="text-[11px] font-mono font-extrabold fill-[var(--amber)]">
                  {activeState.forgetGate.toFixed(2)}
                </text>
              </g>

              {/* Input Gate */}
              <g transform="translate(250, 100)">
                <rect x="-35" y="-25" width="70" height="50" rx="8" fill="var(--sheet)" stroke="var(--teal)" strokeWidth="2" />
                <text x="0" y="-8" textAnchor="middle" className="text-[10px] font-mono font-bold fill-[var(--ink)]">
                  Input Gate
                </text>
                <text x="0" y="10" textAnchor="middle" className="text-[11px] font-mono font-extrabold fill-[var(--teal)]">
                  {activeState.inputGate.toFixed(2)}
                </text>
              </g>

              {/* Candidate Cell State */}
              <g transform="translate(370, 100)">
                <rect x="-35" y="-25" width="70" height="50" rx="8" fill="var(--sheet)" stroke="var(--indigo)" strokeWidth="2" />
                <text x="0" y="-8" textAnchor="middle" className="text-[10px] font-mono font-bold fill-[var(--ink)]">
                  Candidate C̃
                </text>
                <text x="0" y="10" textAnchor="middle" className="text-[11px] font-mono font-extrabold fill-[var(--ink)]">
                  {activeState.candidateCell.toFixed(2)}
                </text>
              </g>

              {/* Output Gate */}
              <g transform="translate(480, 100)">
                <rect x="-35" y="-25" width="70" height="50" rx="8" fill="var(--sheet)" stroke="var(--emerald)" strokeWidth="2" />
                <text x="0" y="-8" textAnchor="middle" className="text-[10px] font-mono font-bold fill-[var(--ink)]">
                  Output Gate
                </text>
                <text x="0" y="10" textAnchor="middle" className="text-[11px] font-mono font-extrabold fill-[var(--emerald)]">
                  {activeState.outputGate.toFixed(2)}
                </text>
              </g>

              {/* Input x_t */}
              <g transform="translate(250, 200)">
                <circle cx="0" cy="0" r="18" fill="var(--pop-bg)" stroke="var(--teal)" strokeWidth="2" />
                <text x="0" y="4" textAnchor="middle" className="text-[11px] font-mono font-bold fill-[var(--ink)]">
                  x
                </text>
              </g>

              <line x1="250" y1="180" x2="250" y2="130" stroke="var(--teal)" strokeWidth="2" markerEnd="url(#lstm-arrow)" />
            </svg>

            {/* Gate Activation Meters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                <div className="text-[11px] font-mono text-[var(--muted)]">Forget Gate (f)</div>
                <div className="text-sm font-mono font-bold text-[var(--amber)]">
                  {(activeState.forgetGate * 100).toFixed(0)}% retention
                </div>
                <div className="w-full bg-[var(--line)] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[var(--amber)] h-full transition-all"
                    style={{ width: `${activeState.forgetGate * 100}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                <div className="text-[11px] font-mono text-[var(--muted)]">Input Gate (i)</div>
                <div className="text-sm font-mono font-bold text-[var(--teal)]">
                  {(activeState.inputGate * 100).toFixed(0)}% uptake
                </div>
                <div className="w-full bg-[var(--line)] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[var(--teal)] h-full transition-all"
                    style={{ width: `${activeState.inputGate * 100}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                <div className="text-[11px] font-mono text-[var(--muted)]">Cell State (C)</div>
                <div className="text-sm font-mono font-bold text-[var(--ink)]">
                  {activeState.cellState.toFixed(3)}
                </div>
                <div className="w-full bg-[var(--line)] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[var(--ink)] h-full transition-all"
                    style={{ width: `${Math.min(100, Math.abs(activeState.cellState) * 50)}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] space-y-1">
                <div className="text-[11px] font-mono text-[var(--muted)]">Output Gate (o)</div>
                <div className="text-sm font-mono font-bold text-[var(--emerald)]">
                  {(activeState.outputGate * 100).toFixed(0)}% output
                </div>
                <div className="w-full bg-[var(--line)] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[var(--emerald)] h-full transition-all"
                    style={{ width: `${activeState.outputGate * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sequence Timeline Step Selector */}
          <div className="studio-card p-4 space-y-3">
            <div className="text-xs font-display font-bold text-[var(--ink)]">
              Sequence Timeline (Click any time step to inspect gates)
            </div>
            <div className="flex flex-wrap gap-2">
              {states.map((st, idx) => (
                <button
                  key={st.step}
                  type="button"
                  onClick={() => setSelectedStepIndex(idx)}
                  className={`px-3 py-2 rounded-xl font-mono text-xs flex flex-col items-center gap-0.5 transition-all ${
                    safeStepIdx === idx ? 'btn-pop' : 'btn-studio'
                  }`}
                >
                  <span className="text-[10px] opacity-75">t={st.step}</span>
                  <span className="font-bold">{st.inputToken}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      }
      mathematicalView={
        <div className="studio-card-inset p-4 font-mono text-xs sm:text-sm space-y-2.5 text-[var(--ink)] tabular-nums">
          <div className="text-xs text-[var(--muted)] mb-1">LSTM Gating Equations (Time Step {activeState.step})</div>
          <div>1. Forget Gate f = σ(W_f · [h, x] + b_f) = <strong>{activeState.forgetGate.toFixed(4)}</strong></div>
          <div>2. Input Gate i = σ(W_i · [h, x] + b_i) = <strong>{activeState.inputGate.toFixed(4)}</strong></div>
          <div>3. Candidate State C̃ = tanh(W_c · [h, x] + b_c) = <strong>{activeState.candidateCell.toFixed(4)}</strong></div>
          <div>4. Cell State Highway C = f · C_prev + i · C̃ = <strong className="text-[var(--emerald)]">{activeState.cellState.toFixed(4)}</strong></div>
          <div>5. Output Gate o = σ(W_o · [h, x] + b_o) = <strong>{activeState.outputGate.toFixed(4)}</strong></div>
          <div>6. Hidden State h = o · tanh(C) = <strong className="text-[var(--teal)]">{activeState.hiddenState.toFixed(4)}</strong></div>
        </div>
      }
      computationalView={
        <div className="studio-card-inset p-4 font-mono text-xs space-y-2 text-[var(--ink-2)] tabular-nums">
          <div className="text-[var(--ink)] font-bold">
            Gradient Flow Analysis: Vanishing Gradient Mitigation
          </div>
          <div>Unlike vanilla RNNs where gradients multiply repeatedly leading to exponential decay, LSTMs maintain an additive memory highway C.</div>
          <div className="text-[var(--emerald)] font-semibold pt-1">
            Current Step Memory Retention Ratio: <strong>{activeState.memoryRetention}%</strong> (Strong long-range gradient preservation)
          </div>
        </div>
      }
      controls={
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              LSTM Configuration &amp; Gates
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-xs"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--ink-2)]">Sequence Scenario</label>
            <select
              value={presetKey}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
            >
              {Object.entries(LSTM_SEQUENCE_PRESETS).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <SliderRow
            label="Forget Gate Bias"
            value={forgetBias}
            min={0.0}
            max={2.5}
            step={0.1}
            onChange={setForgetBias}
          />
          <SliderRow
            label="Input Weight"
            value={inputWeight}
            min={0.2}
            max={1.5}
            step={0.1}
            onChange={setInputWeight}
          />
          <SliderRow
            label="Recurrent Weight"
            value={recurrentWeight}
            min={0.2}
            max={1.5}
            step={0.1}
            onChange={setRecurrentWeight}
          />

          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                const next = (safeStepIdx + 1) % states.length;
                setSelectedStepIndex(next);
                onValidationPass?.('exploration-complete');
              }}
              className="btn-pop w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              Step Forward in Sequence (t → t+1)
            </button>
          </div>
        </div>
      }
    />
  );
};
