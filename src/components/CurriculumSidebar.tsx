import React, { useEffect, useState } from 'react';
import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState } from '../types/academy';
import { CheckCircle2, ChevronRight, Circle, Check } from 'lucide-react';

interface CurriculumSidebarProps {
  activeLessonId: string;
  onSelectLesson: (lessonId: string) => void;
  progress: AcademyProgressState;
}

type FolderTone = 'sand' | 'teal' | 'orange' | 'violet' | 'green';

function getLevelFolderTone(levelNumber: number): FolderTone {
  if (levelNumber <= 1) return 'sand';
  if (levelNumber <= 5) return 'teal';
  if (levelNumber <= 10) return 'orange';
  if (levelNumber === 11) return 'violet';
  return 'green';
}

const FOLDER_FILLS: Record<FolderTone, { fill: string; stroke: string }> = {
  sand: { fill: '#d5b07a', stroke: '#a4824e' },
  teal: { fill: '#2a9d8f', stroke: '#1d7066' },
  orange: { fill: '#e8834d', stroke: '#b8602f' },
  violet: { fill: '#7c63d0', stroke: '#5a43a6' },
  green: { fill: '#3fa456', stroke: '#2a7a3d' },
};

const FolderIcon: React.FC<{ tone: FolderTone }> = ({ tone }) => {
  const colors = FOLDER_FILLS[tone];
  return (
    <svg width="17" height="14" viewBox="0 0 20 16" aria-hidden="true" className="shrink-0">
      <path
        d="M1 3a2 2 0 0 1 2-2h4.2l2 2H17a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3Z"
        fill={colors.fill}
        stroke={colors.stroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M1.5 5.2h17"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
      />
    </svg>
  );
};

export const CurriculumSidebar: React.FC<CurriculumSidebarProps> = ({
  activeLessonId,
  onSelectLesson,
  progress,
}) => {
  const activeLevelNumber =
    ALL_LESSONS.find((l) => l.id === activeLessonId)?.levelNumber ?? 0;

  const [openLevels, setOpenLevels] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    for (const lvl of CURRICULUM_LEVELS) {
      initial[lvl.levelNumber] = lvl.levelNumber === activeLevelNumber || lvl.levelNumber <= 3;
    }
    return initial;
  });

  const [progressExpanded, setProgressExpanded] = useState(false);

  useEffect(() => {
    setOpenLevels((prev) =>
      prev[activeLevelNumber] ? prev : { ...prev, [activeLevelNumber]: true }
    );
  }, [activeLevelNumber]);

  const toggleLevel = (levelNumber: number) => {
    setOpenLevels((prev) => ({ ...prev, [levelNumber]: !prev[levelNumber] }));
  };

  const masteredCount = ALL_LESSONS.filter((l) => progress.lessons[l.id]?.mastered).length;
  const masteryPct = Math.round((masteredCount / ALL_LESSONS.length) * 100);

  return (
    <aside className="studio-card p-3.5 flex flex-col max-h-[calc(100vh-6.5rem)]">
      {/* Tree Root Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
        <div className="flex items-center gap-2 text-xs font-display font-bold text-[var(--ink)]">
          <svg width="16" height="14" viewBox="0 0 20 16" aria-hidden="true" className="text-[var(--ink)]">
            <path d="M1 3a2 2 0 0 1 2-2h4.3l2 2.2H17a2 2 0 0 1 2 2V13a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill="currentColor" />
          </svg>
          <span>Course</span>
        </div>
        <span className="font-mono text-[11px] font-semibold text-[var(--muted)] tabular-nums">
          {`${ALL_LESSONS.length} lessons`}
        </span>
      </div>

      {/* Collapsible Folder Tree */}
      <nav className="flex-1 overflow-y-auto py-2.5 pr-1 space-y-1" aria-label="Curriculum hierarchy">
        {CURRICULUM_LEVELS.map((lvl) => {
          const isOpen = Boolean(openLevels[lvl.levelNumber]);
          const tone = getLevelFolderTone(lvl.levelNumber);
          const lvlMastered = lvl.lessons.filter((l) => progress.lessons[l.id]?.mastered).length;

          return (
            <div key={lvl.id} className="select-none">
              <button
                type="button"
                onClick={() => toggleLevel(lvl.levelNumber)}
                aria-expanded={isOpen}
                className="w-full flex items-center gap-2 py-1.5 px-1.5 rounded-md text-left hover:bg-[var(--card-2)] transition-colors"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--muted)] shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-90' : ''
                  }`}
                />
                <FolderIcon tone={tone} />
                <span className="text-xs font-semibold text-[var(--ink)] truncate flex-1">
                  {String(lvl.levelNumber).padStart(2, '0')}. {lvl.title.replace(/^Level \d+:\s*/, '')}
                </span>
                <span className="font-mono text-[10px] font-semibold text-[var(--muted-2)] tabular-nums shrink-0">
                  {lvlMastered}/{lvl.lessons.length}
                </span>
              </button>

              {isOpen && (
                <ul className="relative ml-3.5 pl-4 my-1 space-y-1 border-l border-[var(--line-strong)]">
                  {lvl.lessons.map((l) => {
                    const lp = progress.lessons[l.id];
                    const isCurrent = l.id === activeLessonId;
                    return (
                      <li key={l.id} className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute -left-4 top-1/2 w-3 border-t border-[var(--line-strong)]"
                        />
                        <button
                          type="button"
                          onClick={() => onSelectLesson(l.id)}
                          className={`w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                            isCurrent
                              ? 'btn-pop'
                              : 'rounded-lg text-[var(--ink-2)] hover:bg-[var(--card-2)] font-medium'
                          }`}
                        >
                          <span className="truncate">{l.title}</span>
                          {lp?.mastered ? (
                            <CheckCircle2
                              className="w-3.5 h-3.5 shrink-0 text-[var(--emerald)]"
                            />
                          ) : lp?.completed ? (
                            <Check
                              className="w-3.5 h-3.5 shrink-0 text-[var(--teal)]"
                            />
                          ) : (
                            <Circle
                              className={`w-3 h-3 shrink-0 ${
                                isCurrent ? 'text-[var(--ink)]' : 'text-[var(--muted-2)]'
                              }`}
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Docked Expandable Progress Card */}
      <div className="pt-2.5 border-t border-[var(--line)]">
        <div className="studio-card-inset p-3">
          <button
            type="button"
            onClick={() => setProgressExpanded((e) => !e)}
            aria-expanded={progressExpanded}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--ink)]">
              Progress
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums">
                {masteryPct}%
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[var(--muted)] transition-transform ${
                  progressExpanded ? 'rotate-90' : ''
                }`}
              />
            </div>
          </button>

          <div className="mt-2 h-2 rounded-full bg-[var(--paper)] border border-[var(--line)] overflow-hidden">
            <div
              className="h-full bg-[var(--emerald)] transition-all duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>

          {progressExpanded && (
            <ul className="mt-2.5 pt-2 border-t border-[var(--line)] max-h-40 overflow-y-auto space-y-1 text-[11px]">
              {CURRICULUM_LEVELS.map((lvl) => {
                const done = lvl.lessons.every((l) => progress.lessons[l.id]?.mastered);
                return (
                  <li key={lvl.id} className="flex items-center justify-between gap-2 text-[var(--ink-2)]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <span
                        className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                          done
                            ? 'bg-[var(--emerald)] border-[var(--emerald)] text-white'
                            : 'border-[var(--line-strong)]'
                        }`}
                      >
                        {done && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate">L{lvl.levelNumber}: {lvl.title.replace(/^Level \d+:\s*/, '')}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[var(--muted)]">
                      {lvl.lessons.filter((l) => progress.lessons[l.id]?.mastered).length}/{lvl.lessons.length}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
};
