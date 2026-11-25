import React, { useMemo, useState } from 'react';
import { Award, ArrowRight, CheckCircle2, Lock } from 'lucide-react';
import { AcademyProgressState } from '../types/academy';
import {
  AchievementBadgeDefinition,
  evaluateAchievementBadges,
} from '../engine/badges';

interface BadgesSectionProps {
  progress: AcademyProgressState;
  onOpenLesson: (lessonId: string) => void;
}

type BadgeFilter = 'all' | 'unlocked' | 'locked';

const BadgeEmblem: React.FC<{
  emblem: AchievementBadgeDefinition['emblem'];
  unlocked: boolean;
}> = ({ emblem, unlocked }) => {
  const strokeColor = unlocked ? 'var(--emerald)' : 'var(--muted)';
  const accentColor = unlocked ? 'var(--teal)' : 'var(--muted-2)';

  return (
    <div
      className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${
        unlocked
          ? 'border-[var(--emerald)] bg-[var(--sheet)]'
          : 'border-[var(--line-strong)] bg-[var(--paper)]'
      }`}
      aria-hidden="true"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        {emblem === 'novice' && (
          <>
            <circle cx="6" cy="7" r="2" stroke={accentColor} strokeWidth="1.6" />
            <circle cx="6" cy="17" r="2" stroke={accentColor} strokeWidth="1.6" />
            <circle cx="18" cy="12" r="2.5" stroke={strokeColor} strokeWidth="1.8" />
            <path d="M8 7.5L15.5 11.2M8 16.5L15.5 12.8" stroke={strokeColor} strokeWidth="1.5" />
          </>
        )}
        {emblem === 'neuron' && (
          <>
            <circle cx="5" cy="6" r="1.75" stroke={accentColor} strokeWidth="1.5" />
            <circle cx="5" cy="12" r="1.75" stroke={accentColor} strokeWidth="1.5" />
            <circle cx="5" cy="18" r="1.75" stroke={accentColor} strokeWidth="1.5" />
            <circle cx="12.5" cy="8.5" r="2" stroke={strokeColor} strokeWidth="1.6" />
            <circle cx="12.5" cy="15.5" r="2" stroke={strokeColor} strokeWidth="1.6" />
            <circle cx="19.5" cy="12" r="2" stroke={strokeColor} strokeWidth="1.8" />
            <path
              d="M6.8 6.5L10.6 8M6.8 12L10.6 9M6.8 12L10.6 15M6.8 17.5L10.6 16M14.5 9L17.6 11.2M14.5 15L17.6 12.8"
              stroke={strokeColor}
              strokeWidth="1.2"
            />
          </>
        )}
        {emblem === 'forward' && (
          <>
            <rect x="3.5" y="5" width="6" height="14" rx="1" stroke={accentColor} strokeWidth="1.5" />
            <rect x="14.5" y="5" width="6" height="14" rx="1" stroke={strokeColor} strokeWidth="1.6" />
            <path d="M10.5 12H13.5M12.2 10L14 12L12.2 14" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {emblem === 'backprop' && (
          <>
            <circle cx="6" cy="12" r="2.2" stroke={strokeColor} strokeWidth="1.7" />
            <circle cx="18" cy="12" r="2.2" stroke={accentColor} strokeWidth="1.7" />
            <path d="M8.5 9.5C10.5 7 13.5 7 15.5 9.5" stroke={accentColor} strokeWidth="1.5" strokeLinecap="round" />
            <path d="M15.5 14.5C13.5 17 10.5 17 8.5 14.5" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" />
            <path d="M10 13.2L8.2 14.5L9.5 16.3" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {emblem === 'optimizer' && (
          <>
            <path d="M4 18C7 10 10 6 12 6C14 6 17 10 20 18" stroke={accentColor} strokeWidth="1.4" strokeDasharray="2 2" />
            <path d="M5.5 15.5L9.5 11.5L11.5 13.5L14.5 9" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="15" cy="8.5" r="2" stroke={strokeColor} strokeWidth="1.6" />
          </>
        )}
        {emblem === 'sequence' && (
          <>
            <rect x="4" y="4" width="16" height="16" rx="1.5" stroke={accentColor} strokeWidth="1.5" />
            <path d="M4 9.3H20M4 14.7H20M9.3 4V20M14.7 4V20" stroke={accentColor} strokeWidth="1.1" />
            <rect x="5.2" y="5.2" width="3" height="3" fill={strokeColor} />
            <rect x="10.5" y="10.5" width="3" height="3" fill={strokeColor} />
            <rect x="15.8" y="15.8" width="3" height="3" fill={strokeColor} />
          </>
        )}
        {emblem === 'systems' && (
          <>
            <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" stroke={strokeColor} strokeWidth="1.7" />
            <rect x="9.5" y="9.5" width="5" height="5" stroke={accentColor} strokeWidth="1.4" />
            <path d="M9.5 3.5V6.5M14.5 3.5V6.5M9.5 17.5V20.5M14.5 17.5V20.5M3.5 9.5H6.5M3.5 14.5H6.5M17.5 9.5H20.5M17.5 14.5H20.5" stroke={accentColor} strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
        {emblem === 'fellow' && (
          <>
            <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" stroke={strokeColor} strokeWidth="1.7" />
            <circle cx="12" cy="12" r="3" stroke={accentColor} strokeWidth="1.6" />
            <path d="M12 3V9M12 15V21M4.5 7.8L9.5 10.6M14.5 13.4L19.5 16.2M19.5 7.8L14.5 10.6M9.5 13.4L4.5 16.2" stroke={accentColor} strokeWidth="1.2" />
          </>
        )}
      </svg>
    </div>
  );
};

export const BadgesSection: React.FC<BadgesSectionProps> = ({
  progress,
  onOpenLesson,
}) => {
  const [filter, setFilter] = useState<BadgeFilter>('all');

  const report = useMemo(() => evaluateAchievementBadges(progress), [progress]);

  const visibleBadges = useMemo(() => {
    if (filter === 'unlocked') return report.badges.filter((b) => b.unlocked);
    if (filter === 'locked') return report.badges.filter((b) => !b.unlocked);
    return report.badges;
  }, [report.badges, filter]);

  return (
    <section
      className="studio-card p-5 space-y-4"
      aria-labelledby="achievement-badges-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <h2
              id="achievement-badges-heading"
              className="font-display text-base font-bold text-[var(--ink)]"
            >
              Milestone Achievement Badges
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Earned automatically from verified lesson completions and mastery milestones across Levels 0–15.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums">
            {`${report.unlockedCount} / ${report.totalCount} Unlocked · ${report.completionPct}%`}
          </span>

          <div
            className="flex items-center gap-1 p-1 rounded-lg bg-[var(--sheet)] border border-[var(--line)]"
            role="group"
            aria-label="Filter achievement badges"
          >
            {(
              [
                { id: 'all', label: `All (${report.totalCount})` },
                { id: 'unlocked', label: `Unlocked (${report.unlockedCount})` },
                {
                  id: 'locked',
                  label: `In Progress (${report.totalCount - report.unlockedCount})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                aria-pressed={filter === opt.id}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? 'btn-pop'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visibleBadges.length === 0 ? (
        <div className="studio-card-inset p-6 text-center text-xs text-[var(--muted)]">
          {filter === 'unlocked'
            ? 'No achievement badges unlocked yet. Complete your first lessons via Quick Knowledge Check or earn mastery to unlock Neural Novice.'
            : 'Every milestone badge across the curriculum has been unlocked.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {visibleBadges.map((badge) => (
            <div
              key={badge.id}
              className={`studio-card-inset p-4 flex flex-col justify-between gap-3 ${
                badge.unlocked ? 'border-[var(--emerald)]' : ''
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <BadgeEmblem emblem={badge.emblem} unlocked={badge.unlocked} />
                  <div className="flex items-center gap-1 text-[11px] font-mono font-semibold shrink-0">
                    {badge.unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[var(--emerald)]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Unlocked
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Locked
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                    {`${badge.category} · ${badge.progressCurrent}/${badge.progressTarget} milestones`}
                  </div>
                  <h3 className="font-display text-sm font-bold text-[var(--ink)] mt-0.5">
                    {badge.title}
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] leading-relaxed mt-1">
                    {badge.description}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-[var(--muted)] leading-snug">
                    {badge.criteriaLabel}
                  </div>
                  <svg
                    viewBox="0 0 100 5"
                    preserveAspectRatio="none"
                    className="w-full h-1.5 rounded bg-[var(--paper)] border border-[var(--line)] block"
                    role="img"
                    aria-label={`${badge.title} progress: ${badge.progressPct}%`}
                  >
                    <rect
                      x="0"
                      y="0"
                      width={badge.progressPct}
                      height="5"
                      fill={badge.unlocked ? 'var(--emerald)' : 'var(--teal)'}
                    />
                  </svg>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  {`${badge.progressPct}%`}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenLesson(badge.nextLessonId)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--teal)] hover:underline whitespace-nowrap shrink-0"
                >
                  {badge.unlocked ? 'Review Lesson' : 'Open Milestone Lesson'}
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
