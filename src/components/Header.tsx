import React from 'react';
import { NavSection } from '../types/academy';
import { Search, Sun, Moon, BookOpen, FlaskConical, Code2, Target, BarChart3, Compass, LogIn, LogOut } from 'lucide-react';

interface HeaderProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenTutor: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onOpenSearch?: () => void;
  userEmail?: string | null;
  userName?: string | null;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'curriculum', label: 'Curriculum', icon: BookOpen },
  { id: 'laboratories', label: 'Laboratories', icon: FlaskConical },
  { id: 'workspace', label: 'Workspace', icon: Code2 },
  { id: 'challenges', label: 'Challenges', icon: Target },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
];

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  onSelectSection,
  onOpenTutor,
  isDark = false,
  onToggleTheme,
  onOpenSearch,
  userEmail = null,
  userName = null,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header className="studio-topbar sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Emblem & Wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('overview')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer group"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 32 32"
            aria-hidden="true"
            className="shrink-0 drop-shadow-[1px_1.5px_0_rgba(29,27,24,0.65)]"
          >
            <path
              d="M7 9L16 6L25 16M7 9L16 25L25 16M7 23L16 6M7 23L16 25"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <circle cx="7" cy="9" r="3.4" fill="#fcd4ad" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="7" cy="23" r="3.4" fill="#a9c5e8" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="16" cy="6" r="3.4" fill="#cfe3b2" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="16" cy="25" r="3.4" fill="#e7ddf5" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="25" cy="16" r="3.8" fill="#cfe3b2" stroke="currentColor" strokeWidth="1.7" />
          </svg>
          <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[var(--ink)]">
            Neural <span className="brand-highlight">Academy</span>
          </span>
        </button>

        {/* Zone 2: Primary Tactile Mode Navigation */}
        <nav className="hidden lg:flex items-center gap-1.5" aria-label="Primary sections">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'btn-pop'
                    : 'rounded-lg text-[var(--ink-2)] hover:bg-[var(--card-2)] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search Trigger + Theme Switch + Account + Contextual Tutor */}
        <div className="flex items-center gap-2 shrink-0">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search concepts, lessons, and labs"
              className="btn-studio hidden sm:inline-flex items-center gap-2 h-8 px-2.5 text-xs text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Search concepts…</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-semibold rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--muted)]">
                ⌘K
              </kbd>
            </button>
          )}

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light drafting theme' : 'Switch to dark charcoal theme'}
              className="btn-studio inline-flex items-center justify-center w-8 h-8 text-[var(--ink-2)]"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          )}

          {userEmail && onSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${userName || userEmail} — click to sign out`}
              className="btn-studio hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 text-xs text-[var(--ink-2)] whitespace-nowrap shrink-0"
            >
              <span className="max-w-[110px] truncate font-medium">{userName || userEmail}</span>
              <LogOut className="w-3.5 h-3.5 text-[var(--muted)]" />
            </button>
          ) : (
            onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="btn-studio hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[var(--ink-2)] whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )
          )}

          <button
            type="button"
            onClick={onOpenTutor}
            className="btn-pop h-8 px-3 text-xs whitespace-nowrap shrink-0"
          >
            Ask Tutor
          </button>
        </div>
      </div>

      {/* Compact mobile & tablet nav bar */}
      <div className="lg:hidden flex items-center gap-2 overflow-x-auto px-4 pb-2 pt-1 border-t border-[var(--line)]">
        {NAV_ITEMS.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                active
                  ? 'btn-pop'
                  : 'rounded-md text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-xs text-[var(--muted)] whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" /> Search
          </button>
        )}
      </div>
    </header>
  );
};
