import React, { useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import { LabId } from '../types/academy';
import { searchGlossaryTerms } from '../engine/glossary';

interface GlossaryModalProps {
  open: boolean;
  onClose: () => void;
  activeLab?: LabId;
}

export const GlossaryModal: React.FC<GlossaryModalProps> = ({
  open,
  onClose,
  activeLab,
}) => {
  const [query, setQuery] = useState('');
  const [filterToLab, setFilterToLab] = useState(false);

  const terms = useMemo(
    () => searchGlossaryTerms(query, filterToLab ? activeLab : undefined),
    [query, filterToLab, activeLab]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[6vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Neural Network Laboratory Glossary"
    >
      <div
        className="w-full max-w-3xl studio-card overflow-hidden border-[1.5px] border-[var(--ink)] max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--line)] bg-[var(--paper-2)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-[var(--teal)] shrink-0" />
            <h2 className="font-display text-sm font-bold text-[var(--ink)] truncate">
              Neural Network Engineering Glossary
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-studio p-1.5 text-[var(--ink-2)]"
            aria-label="Close glossary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--line)] bg-[var(--sheet)] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--paper)]">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms (weight, gradient, tensor, attention)..."
              className="w-full bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--muted-2)] focus:outline-none"
            />
          </div>
          {activeLab && (
            <button
              type="button"
              onClick={() => setFilterToLab((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                filterToLab ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              {filterToLab ? 'Showing Current Lab Terms' : 'Filter to Current Lab'}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {terms.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--muted)]">
              No glossary entries match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            terms.map((item) => (
              <div key={item.id} className="studio-card-inset p-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                      {item.term}
                    </h3>
                    {item.symbol && (
                      <span className="font-mono text-xs text-[var(--teal)]">
                        {item.symbol}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {`Labs: ${item.relatedLabs.slice(0, 3).join(' · ')}`}
                  </span>
                </div>

                <p className="text-xs text-[var(--ink)] leading-relaxed">
                  <strong>Beginner explanation:</strong> {item.beginnerExplanation}
                </p>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  <strong>Why it matters:</strong> {item.whyItMatters}
                </p>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  <strong>Intuition analogy:</strong> {item.analogy}
                </p>
                <div className="p-2 rounded bg-[var(--sheet)] border border-[var(--line)] font-mono text-[11px] text-[var(--ink)] tabular-nums">
                  {`Math: ${item.mathNotation}`}
                </div>
                <p className="text-[11px] text-[var(--ink-2)] font-mono tabular-nums">
                  <strong>How it operates / Example:</strong> {item.visualExample}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)] pt-1">
                  <span>{`Prerequisites: ${item.prerequisiteConcepts.join(', ')}`}</span>
                  <span>{`Related: ${item.relatedConcepts.join(', ')}`}</span>
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-relaxed border-t border-[var(--line-soft)] pt-2">
                  <strong>Technical definition:</strong> {item.technicalDefinition}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
