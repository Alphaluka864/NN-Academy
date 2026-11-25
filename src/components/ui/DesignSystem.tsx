import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Cpu,
  FlaskConical,
  Loader2,
  RefreshCw,
  Server,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { WorkspacePresetId } from '../../stores/workspaceStore';

/**
 * 1. ErrorBoundary (Document 12 Section 36 Phase 1)
 */
interface ErrorBoundaryProps {
  sectionTitle: string;
  onReturnOverview?: () => void;
  children?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class WorkspaceErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error in workspace.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="max-w-[900px] mx-auto my-8 studio-card p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-[var(--amber)] font-display font-bold text-base">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>Workspace Recovery · {this.props.sectionTitle}</span>
          </div>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            A localized component fault was caught before affecting the rest of the Academy. Your saved curriculum progress and experiment records remain intact.
          </p>
          {this.state.errorMessage && (
            <div className="studio-card-inset p-3 font-mono text-xs text-[var(--muted)] overflow-x-auto">
              {this.state.errorMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: null })}
              className="btn-pop inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload Section
            </button>
            {this.props.onReturnOverview && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: null });
                  this.props.onReturnOverview?.();
                }}
                className="btn-studio px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Return to Overview
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * 2. Contextual Breadcrumbs (Document 12 Section 4.3 & 8.4)
 */
export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export const Breadcrumbs: React.FC<{ items: BreadcrumbItem[] }> = ({ items }) => {
  return (
    <nav aria-label="Workspace breadcrumb" className="flex items-center gap-1.5 text-xs text-[var(--muted)] min-w-0 overflow-x-auto">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--muted-2)]" aria-hidden="true" />}
            {item.onClick && !isLast ? (
              <button
                type="button"
                onClick={item.onClick}
                className="hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </button>
            ) : (
              <span
                aria-current={isLast ? 'page' : undefined}
                className={`truncate ${isLast ? 'font-semibold text-[var(--ink)]' : 'whitespace-nowrap shrink-0'}`}
              >
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

/**
 * 3. Execution Environment Separation Indicator (Document 12 Section 2.1 Principle 7 & Section 13.5)
 * Explicitly pairs icon + text label (never color alone).
 */
export type ExecutionEnvKind =
  | 'browser_simulation'
  | 'python_worker'
  | 'pytorch_execution'
  | 'theoretical_estimate';

export const ExecutionEnvironmentBadge: React.FC<{
  kind: ExecutionEnvKind;
  detail?: string;
}> = ({ kind, detail }) => {
  const config: Record<
    ExecutionEnvKind,
    { label: string; toneClass: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    browser_simulation: {
      label: 'Browser JS Simulation',
      toneClass: 'text-[var(--teal)] border-[var(--line-strong)] bg-[var(--sheet)]',
      Icon: FlaskConical,
    },
    python_worker: {
      label: 'Isolated Server Python Worker',
      toneClass: 'text-[var(--accent)] border-[var(--line-strong)] bg-[var(--sheet)]',
      Icon: Server,
    },
    pytorch_execution: {
      label: 'Backend PyTorch Worker',
      toneClass: 'text-[var(--violet)] border-[var(--line-strong)] bg-[var(--sheet)]',
      Icon: Cpu,
    },
    theoretical_estimate: {
      label: 'Analytical Estimate',
      toneClass: 'text-[var(--muted)] border-[var(--line)] bg-[var(--card-2)]',
      Icon: Cpu,
    },
  };
  const { label, toneClass, Icon } = config[kind];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono whitespace-nowrap shrink-0 ${toneClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {detail ? <span className="text-[var(--muted)]">· {detail}</span> : null}
    </span>
  );
};

/**
 * 4. Non-Hue-Only Status Indicator (Document 12 Section 22.3 & 28.2)
 */
export const NonColorStatusBadge: React.FC<{
  tone: 'nominal' | 'warning' | 'error' | 'running' | 'offline';
  label: string;
}> = ({ tone, label }) => {
  const styles: Record<
    typeof tone,
    { glyph: string; colorClass: string; Icon?: React.ComponentType<{ className?: string }> }
  > = {
    nominal: { glyph: '●', colorClass: 'text-[var(--emerald)]', Icon: CheckCircle2 },
    warning: { glyph: '▲', colorClass: 'text-[var(--amber)]', Icon: AlertTriangle },
    error: { glyph: '✖', colorClass: 'text-[var(--error)]', Icon: XCircle },
    running: { glyph: '↻', colorClass: 'text-[var(--accent)]', Icon: Loader2 },
    offline: { glyph: '■', colorClass: 'text-[var(--muted)]', Icon: WifiOff },
  };
  const cfg = styles[tone];
  const Icon = cfg.Icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.colorClass}`}>
      {Icon ? (
        <Icon className={`w-3.5 h-3.5 shrink-0 ${tone === 'running' ? 'animate-spin' : ''}`} aria-hidden="true" />
      ) : (
        <span aria-hidden="true">{cfg.glyph}</span>
      )}
      <span>{label}</span>
    </span>
  );
};

/**
 * 5. Unified State Notice: Loading, Empty, Error, Offline/Stale (Document 12 Section 32)
 */
export const StateNotice: React.FC<{
  variant: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
  message: string;
  requestId?: string | null;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ variant, title, message, requestId, actionLabel, onAction }) => {
  const isError = variant === 'error';
  const isLoading = variant === 'loading';
  const isOffline = variant === 'offline';

  return (
    <div
      role={isError || isOffline ? 'alert' : 'status'}
      className="studio-card-inset p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {isLoading ? (
          <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin mt-0.5 shrink-0" aria-hidden="true" />
        ) : isError ? (
          <AlertTriangle className="w-4 h-4 text-[var(--error)] mt-0.5 shrink-0" aria-hidden="true" />
        ) : isOffline ? (
          <WifiOff className="w-4 h-4 text-[var(--amber)] mt-0.5 shrink-0" aria-hidden="true" />
        ) : (
          <FlaskConical className="w-4 h-4 text-[var(--muted)] mt-0.5 shrink-0" aria-hidden="true" />
        )}
        <div className="space-y-0.5 min-w-0">
          <div className="font-display font-bold text-[var(--ink)]">{title}</div>
          <p className="text-[var(--muted)] leading-relaxed">{message}</p>
          {requestId && (
            <div className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
              Request ID: {requestId}
            </div>
          )}
        </div>
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-studio px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

/**
 * 6. Workspace Layout Preset Switcher (Document 12 Section 23.3)
 */
const WORKSPACE_PRESETS: Array<{ id: WorkspacePresetId; label: string }> = [
  { id: 'learning', label: 'Learning' },
  { id: 'simulation', label: 'Simulation' },
  { id: 'coding', label: 'Coding' },
  { id: 'training', label: 'Training' },
  { id: 'research', label: 'Research' },
];

export const WorkspacePresetBar: React.FC<{
  activePreset: WorkspacePresetId;
  onSelectPreset: (preset: WorkspacePresetId) => void;
}> = ({ activePreset, onSelectPreset }) => {
  return (
    <div
      role="group"
      aria-label="Workspace layout presets"
      className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-[var(--line)] bg-[var(--card-2)] overflow-x-auto"
    >
      {WORKSPACE_PRESETS.map((preset) => {
        const active = activePreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectPreset(preset.id)}
            aria-pressed={active}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[var(--pop-bg)] text-[var(--ink)] border border-[var(--ink)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)] border border-transparent'
            }`}
          >
            {preset.label}
          </button>
        );
      })}
    </div>
  );
};
