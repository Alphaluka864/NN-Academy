import React, { useState } from 'react';
import { Eye, Sigma, Cpu, Maximize2, Minimize2 } from 'lucide-react';

export type SimViewMode = 'visual' | 'mathematical' | 'computational';

interface LabShellProps {
  title: string;
  subtitle: string;
  selectedComponent: string;
  visualView: React.ReactNode;
  mathematicalView: React.ReactNode;
  computationalView: React.ReactNode;
  controls?: React.ReactNode;
  banner?: React.ReactNode;
}

export const LabShell: React.FC<LabShellProps> = ({
  title,
  subtitle,
  selectedComponent,
  visualView,
  mathematicalView,
  computationalView,
  controls,
  banner,
}) => {
  const [viewMode, setViewMode] = useState<SimViewMode>('visual');
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={
        expanded
          ? 'fixed inset-3 z-40 studio-card flex flex-col overflow-hidden border-[1.5px] border-[var(--ink)]'
          : 'studio-card overflow-hidden'
      }
    >
      {/* Stage Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-[var(--line)] bg-[var(--sheet)]">
        <div className="min-w-0">
          <h3 className="text-base font-display font-bold text-[var(--ink)] truncate">
            {title}
          </h3>
          <p className="text-xs text-[var(--muted)] truncate">
            {subtitle} · Inspecting:{' '}
            <span className="font-mono font-semibold text-[var(--accent)]">
              {selectedComponent}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--card-2)] border border-[var(--line)]">
            {[
              { id: 'visual' as const, label: 'Visual', icon: Eye },
              { id: 'mathematical' as const, label: 'Mathematical', icon: Sigma },
              { id: 'computational' as const, label: 'Computational', icon: Cpu },
            ].map((item) => {
              const Icon = item.icon;
              const active = viewMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewMode(item.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'btn-pop'
                      : 'rounded-md text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Exit fullscreen stage' : 'Expand stage'}
            aria-label={expanded ? 'Exit fullscreen stage' : 'Expand stage'}
            className="btn-studio inline-flex items-center justify-center w-8 h-8 text-[var(--ink-2)]"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {banner && (
        <div className="px-5 py-2.5 border-b border-[var(--line)] bg-[var(--paper-2)]">
          {banner}
        </div>
      )}

      <div className={`grid grid-cols-1 xl:grid-cols-12 ${expanded ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>
        <div className={`${controls ? 'xl:col-span-8' : 'xl:col-span-12'} p-5`}>
          {viewMode === 'visual' && visualView}
          {viewMode === 'mathematical' && mathematicalView}
          {viewMode === 'computational' && computationalView}
        </div>

        {controls && (
          <div className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-[var(--line)] p-5 bg-[var(--paper-2)]/70">
            {controls}
          </div>
        )}
      </div>
    </div>
  );
};
