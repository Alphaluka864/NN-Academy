import { useState, useEffect, useCallback, useMemo } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Header } from './components/Header';
import { SearchModal } from './components/SearchModal';
import { OverviewSection } from './components/OverviewSection';
import { CurriculumWorkspace } from './components/CurriculumWorkspace';
import { LaboratoriesHub } from './components/LaboratoriesHub';
import { PythonWorkspaceView } from './components/labs/PythonWorkspaceView';
import { ChallengesSection, ProgressSection } from './components/ChallengesAndProgress';
import { TutorDrawer } from './components/TutorDrawer';
import {
  BreadcrumbItem,
  Breadcrumbs,
  StateNotice,
  WorkspaceErrorBoundary,
  WorkspacePresetBar,
} from './components/ui/DesignSystem';
import { CURRICULUM_LEVELS, ALL_LESSONS, getLessonById } from './data/curriculum';
import { useAuth } from './contexts/AuthContext';
import { fetchCloudProgress, pushCloudProgress } from './api/client';
import { academyQueryClient } from './lib/queryClient';
import { useWorkspaceStore } from './stores/workspaceStore';
import {
  AcademyProgressState,
  ResearchDossierEntry,
  SimulationSnapshot,
} from './types/academy';

const PROGRESS_STORAGE_KEY = 'nn_academy_progress_v1';
const THEME_STORAGE_KEY = 'nn_academy_theme_v1';

const DEFAULT_PROGRESS: AcademyProgressState = {
  lessons: {},
  completedChallenges: [],
  researchReportsCount: 0,
  researchDossier: [],
};

function computeMastered(practicalPassed: boolean, quizScore: number | null): boolean {
  return practicalPassed && quizScore !== null && quizScore >= 80;
}

export default function App() {
  const { firebaseUser, sessionUser, signInWithGoogle, signOutUser, authFetch } = useAuth();
  const activeSection = useWorkspaceStore((s) => s.activeSection);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const activeLessonId = useWorkspaceStore((s) => s.activeLessonId);
  const setActiveLessonId = useWorkspaceStore((s) => s.setActiveLessonId);
  const activeLab = useWorkspaceStore((s) => s.activeLab);
  const setActiveLab = useWorkspaceStore((s) => s.setActiveLab);
  const workspacePreset = useWorkspaceStore((s) => s.workspacePreset);
  const applyWorkspacePreset = useWorkspaceStore((s) => s.applyWorkspacePreset);
  const activeExecutionJobId = useWorkspaceStore((s) => s.activeExecutionJobId);
  const setActiveExecutionJobId = useWorkspaceStore((s) => s.setActiveExecutionJobId);
  const isOnline = useWorkspaceStore((s) => s.isOnline);
  const setOnlineStatus = useWorkspaceStore((s) => s.setOnlineStatus);
  const tutorOpen = useWorkspaceStore((s) => s.tutorOpen);
  const setTutorOpen = useWorkspaceStore((s) => s.setTutorOpen);
  const searchOpen = useWorkspaceStore((s) => s.searchOpen);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const [simulationSnapshot, setSimulationSnapshot] = useState<SimulationSnapshot | null>(null);
  const [cloudHydrated, setCloudHydrated] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const [progress, setProgress] = useState<AcademyProgressState>(() => {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AcademyProgressState> | null;
        if (parsed && typeof parsed === 'object') {
          return {
            lessons:
              parsed.lessons && typeof parsed.lessons === 'object' ? parsed.lessons : {},
            completedChallenges: Array.isArray(parsed.completedChallenges)
              ? parsed.completedChallenges
              : [],
            researchReportsCount:
              typeof parsed.researchReportsCount === 'number' &&
              Number.isFinite(parsed.researchReportsCount)
                ? parsed.researchReportsCount
                : 0,
            researchDossier: Array.isArray(parsed.researchDossier)
              ? parsed.researchDossier
              : [],
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PROGRESS;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.dataset.theme = 'dark';
    } else {
      root.classList.remove('dark');
      delete root.dataset.theme;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#211e1a' : '#f4ebe0');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(!useWorkspaceStore.getState().searchOpen);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setSearchOpen]);

  useEffect(() => {
    const handleOnline = () => setOnlineStatus(true);
    const handleOffline = () => setOnlineStatus(false);
    setOnlineStatus(typeof navigator !== 'undefined' ? navigator.onLine : true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnlineStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore
    }
  }, [progress]);

  useEffect(() => {
    if (!firebaseUser) {
      setCloudHydrated(false);
      return;
    }
    let cancelled = false;
    fetchCloudProgress(authFetch)
      .then((remote) => {
        if (cancelled || !remote) return;
        setProgress((local) => {
          const mergedLessons = { ...remote.lessons };
          for (const [lid, lp] of Object.entries(local.lessons)) {
            const ex = mergedLessons[lid];
            mergedLessons[lid] = {
              viewed: Boolean(ex?.viewed || lp.viewed),
              completed: Boolean(ex?.completed || lp.completed),
              quickCheckPassed: Boolean(ex?.quickCheckPassed || lp.quickCheckPassed),
              practicalPassed: Boolean(ex?.practicalPassed || lp.practicalPassed),
              quizScore:
                ex?.quizScore !== null && ex?.quizScore !== undefined
                  ? Math.max(ex.quizScore, lp.quizScore ?? 0)
                  : lp.quizScore,
              mastered: Boolean(ex?.mastered || lp.mastered),
            };
          }
          const mergedChallenges = Array.from(
            new Set([...remote.completedChallenges, ...local.completedChallenges])
          );
          const remoteDossier = remote.researchDossier ?? [];
          const localDossier = local.researchDossier ?? [];
          const seenDossier = new Set(remoteDossier.map((d) => d.id));
          const mergedDossier = [
            ...remoteDossier,
            ...localDossier.filter((d) => !seenDossier.has(d.id)),
          ].slice(0, 50);

          return {
            lessons: mergedLessons,
            completedChallenges: mergedChallenges,
            researchReportsCount: Math.max(remote.researchReportsCount, local.researchReportsCount),
            researchDossier: mergedDossier,
          };
        });
        setCloudHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setCloudHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    if (!firebaseUser || !cloudHydrated) return;
    const timer = window.setTimeout(() => {
      void pushCloudProgress(authFetch, progress);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [firebaseUser, cloudHydrated, progress, authFetch]);

  const handleMarkViewed = useCallback((lessonId: string) => {
    setProgress((prev) => {
      const existing = prev.lessons[lessonId];
      if (existing?.viewed) return prev;
      return {
        ...prev,
        lessons: {
          ...prev.lessons,
          [lessonId]: {
            viewed: true,
            completed: existing?.completed ?? false,
            quickCheckPassed: existing?.quickCheckPassed ?? false,
            practicalPassed: existing?.practicalPassed ?? false,
            quizScore: existing?.quizScore ?? null,
            mastered: existing?.mastered ?? false,
          },
        },
      };
    });
  }, []);

  const handleMarkLessonCompleted = useCallback((lessonId: string, completed: boolean) => {
    setProgress((prev) => {
      const existing = prev.lessons[lessonId];
      return {
        ...prev,
        lessons: {
          ...prev.lessons,
          [lessonId]: {
            viewed: true,
            completed,
            quickCheckPassed: completed ? true : existing?.quickCheckPassed ?? false,
            practicalPassed: existing?.practicalPassed ?? false,
            quizScore: existing?.quizScore ?? null,
            mastered: existing?.mastered ?? false,
          },
        },
      };
    });
  }, []);

  const handleMarkPracticalPassed = useCallback((lessonId: string) => {
    setProgress((prev) => {
      const existing = prev.lessons[lessonId];
      if (existing?.practicalPassed) return prev;
      const quizScore = existing?.quizScore ?? null;
      return {
        ...prev,
        lessons: {
          ...prev.lessons,
          [lessonId]: {
            viewed: true,
            practicalPassed: true,
            quizScore,
            mastered: computeMastered(true, quizScore),
          },
        },
      };
    });
  }, []);

  const handleSubmitQuizScore = useCallback((lessonId: string, scorePct: number) => {
    setProgress((prev) => {
      const existing = prev.lessons[lessonId];
      const practicalPassed = existing?.practicalPassed ?? false;
      const bestScore = existing?.quizScore !== null && existing?.quizScore !== undefined
        ? Math.max(existing.quizScore, scorePct)
        : scorePct;
      return {
        ...prev,
        lessons: {
          ...prev.lessons,
          [lessonId]: {
            viewed: true,
            practicalPassed,
            quizScore: bestScore,
            mastered: computeMastered(practicalPassed, bestScore),
          },
        },
      };
    });
  }, []);

  // Maps lab validations to matching lessons & engineering challenges
  const challengeCheckMap: Record<string, string> = {
    'neuron-and-gate': 'ch-neuron-and',
    'mlp-xor-minimal': 'ch-xor-minimal',
    'backprop-step-reduce': 'ch-backprop-verify',
    'optimizer-converge': 'ch-ravine-opt',
    'cure-failure-pass': 'ch-cure-failure',
    'systems-latency-budget': 'ch-systems-sla',
    'mlops-drift-rollback': 'ch-mlops-drift',
    'research-ablation-report': 'ch-research-ablation',
  };

  const handleChallengeUnlock = useCallback((checkType: string) => {
    const chId = challengeCheckMap[checkType];
    if (!chId) return;
    setProgress((prev) => {
      if (prev.completedChallenges.includes(chId)) return prev;
      return {
        ...prev,
        completedChallenges: [...prev.completedChallenges, chId],
      };
    });
  }, []);

  const handleGlobalLabValidation = useCallback((checkType: string) => {
    setProgress((prev) => {
      const nextLessons = { ...prev.lessons };
      let changed = false;

      for (const l of ALL_LESSONS) {
        if (l.practicalExercise.checkType === checkType && l.labId === activeLab) {
          const ex = nextLessons[l.id];
          if (!ex?.practicalPassed) {
            const quizScore = ex?.quizScore ?? null;
            nextLessons[l.id] = {
              viewed: ex?.viewed ?? false,
              practicalPassed: true,
              quizScore,
              mastered: computeMastered(true, quizScore),
            };
            changed = true;
          }
        }
      }

      const chId = challengeCheckMap[checkType];
      const nextChallenges =
        chId && !prev.completedChallenges.includes(chId)
          ? [...prev.completedChallenges, chId]
          : prev.completedChallenges;

      if (!changed && nextChallenges === prev.completedChallenges) return prev;
      return {
        ...prev,
        lessons: nextLessons,
        completedChallenges: nextChallenges,
      };
    });
  }, [activeLab]);

  const handleToggleChallenge = useCallback((challengeId: string) => {
    setProgress((prev) => {
      const exists = prev.completedChallenges.includes(challengeId);
      return {
        ...prev,
        completedChallenges: exists
          ? prev.completedChallenges.filter((c) => c !== challengeId)
          : [...prev.completedChallenges, challengeId],
      };
    });
  }, []);

  const handleResearchReport = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      researchReportsCount: prev.researchReportsCount + 1,
    }));
  }, []);

  const handleSaveDossierEntry = useCallback((entry: ResearchDossierEntry) => {
    setProgress((prev) => {
      const existing = prev.researchDossier ?? [];
      return {
        ...prev,
        researchReportsCount: prev.researchReportsCount + 1,
        researchDossier: [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 50),
      };
    });
  }, []);

  const currentLesson = getLessonById(activeLessonId) ?? CURRICULUM_LEVELS[0].lessons[0];
  const currentLevel = CURRICULUM_LEVELS.find((l) => l.levelNumber === currentLesson.levelNumber);

  const sectionLabelMap: Record<typeof activeSection, string> = {
    overview: 'Learning Overview',
    curriculum: 'Curriculum Engine',
    laboratories: 'Simulation & Research Labs',
    workspace: 'Python Engineering Workspace',
    challenges: 'Engineering Challenges',
    progress: 'Competence & Mastery',
  };

  const breadcrumbItems = useMemo<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [
      { label: 'Academy', onClick: () => setActiveSection('overview') },
      { label: sectionLabelMap[activeSection], onClick: () => setActiveSection(activeSection) },
    ];
    if (activeSection === 'curriculum') {
      items.push({ label: `Level ${currentLesson.levelNumber}: ${currentLesson.title}` });
    } else if (activeSection === 'laboratories') {
      items.push({ label: activeLab });
    } else if (activeSection === 'workspace') {
      items.push({
        label: activeExecutionJobId ? `Job ${activeExecutionJobId}` : 'Isolated Python Sandbox',
      });
    }
    return items;
  }, [activeSection, currentLesson.levelNumber, currentLesson.title, activeLab, activeExecutionJobId, setActiveSection]);

  return (
    <QueryClientProvider client={academyQueryClient}>
      <div className="studio-canvas min-h-screen flex flex-col text-[var(--ink)]">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <Header
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onOpenTutor={() => setTutorOpen(true)}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onOpenSearch={() => setSearchOpen(true)}
          userEmail={sessionUser?.email ?? firebaseUser?.email ?? null}
          userName={sessionUser?.displayName ?? firebaseUser?.displayName ?? null}
          onSignIn={signInWithGoogle}
          onSignOut={signOutUser}
        />

        {/* Contextual Navigation Breadcrumb & Layout Preset Strip (Document 12 §4.3 & §23.3) */}
        <div className="border-b border-[var(--line)] bg-[var(--sheet)]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
            <Breadcrumbs items={breadcrumbItems} />
            <WorkspacePresetBar
              activePreset={workspacePreset}
              onSelectPreset={applyWorkspacePreset}
            />
          </div>
        </div>

        {!isOnline && (
          <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4">
            <StateNotice
              variant="offline"
              title="Offline Mode — Browser Simulation Remains Active"
              message="Network connection is unavailable. Browser JS mathematical simulations work offline; server Python execution, cloud sync, and AI tutoring will resume once connectivity returns."
            />
          </div>
        )}

        <div id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          <WorkspaceErrorBoundary
            sectionTitle={sectionLabelMap[activeSection]}
            onReturnOverview={() => setActiveSection('overview')}
          >
            {activeSection === 'overview' && (
              <OverviewSection
                progress={progress}
                isDark={isDark}
                onToggleTheme={() => setIsDark((d) => !d)}
                onStartLesson={(lessonId) => {
                  setActiveLessonId(lessonId);
                  setActiveSection('curriculum');
                }}
                onOpenLab={(labId) => {
                  setActiveLab(labId);
                  setActiveSection('laboratories');
                }}
                onNavigate={setActiveSection}
              />
            )}

            {activeSection === 'curriculum' && (
              <CurriculumWorkspace
                activeLessonId={activeLessonId}
                onSelectLesson={setActiveLessonId}
                progress={progress}
                onMarkViewed={handleMarkViewed}
                onMarkLessonCompleted={handleMarkLessonCompleted}
                onMarkPracticalPassed={handleMarkPracticalPassed}
                onValidationCheck={handleChallengeUnlock}
                onSubmitQuizScore={handleSubmitQuizScore}
                simulationSnapshot={simulationSnapshot}
                onSnapshotChange={setSimulationSnapshot}
                onResearchReport={handleResearchReport}
                onSaveDossierEntry={handleSaveDossierEntry}
                savedDossier={progress.researchDossier ?? []}
                onOpenTutor={() => setTutorOpen(true)}
              />
            )}

            {activeSection === 'laboratories' && (
              <LaboratoriesHub
                activeLab={activeLab}
                onSelectLab={setActiveLab}
                onSnapshotChange={setSimulationSnapshot}
                onValidationPass={handleGlobalLabValidation}
                onResearchReport={handleResearchReport}
                onSaveDossierEntry={handleSaveDossierEntry}
                savedDossier={progress.researchDossier ?? []}
                simulationSnapshot={simulationSnapshot}
                progress={progress}
                onSelectLesson={(lessonId) => {
                  setActiveLessonId(lessonId);
                  setActiveSection('curriculum');
                }}
                onOpenSearch={() => setSearchOpen(true)}
              />
            )}

            {activeSection === 'workspace' && (
              <PythonWorkspaceView
                onSnapshotChange={setSimulationSnapshot}
                onActiveJobChange={setActiveExecutionJobId}
              />
            )}

            {activeSection === 'challenges' && (
              <ChallengesSection
                progress={progress}
                onLaunchLab={(labId) => {
                  setActiveLab(labId);
                  setActiveSection('laboratories');
                }}
                onToggleChallenge={handleToggleChallenge}
              />
            )}

            {activeSection === 'progress' && (
              <ProgressSection
                progress={progress}
                onOpenLesson={(lessonId) => {
                  setActiveLessonId(lessonId);
                  setActiveSection('curriculum');
                }}
                onOpenLab={(labId) => {
                  setActiveLab(labId);
                  setActiveSection('laboratories');
                }}
                onResetProgress={() => setProgress(DEFAULT_PROGRESS)}
              />
            )}
          </WorkspaceErrorBoundary>
        </div>

        <footer className="border-t border-[var(--line)] bg-[var(--paper-2)] py-4 px-6 text-xs text-[var(--muted)]">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
            <span>Neural Network Engineering Academy · Levels 0–15</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="btn-studio px-2.5 py-1 text-xs"
              >
                Quick Search (⌘K)
              </button>
              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                className="hover:text-[var(--ink)] transition-colors"
              >
                Switch to {isDark ? 'Light' : 'Dark'} Theme
              </button>
              <button
                type="button"
                onClick={() => setTutorOpen(true)}
                className="hover:text-[var(--ink)] transition-colors"
              >
                Contextual Tutor
              </button>
            </div>
          </div>
        </footer>

        <SearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onSelectLesson={(lessonId) => {
            setActiveLessonId(lessonId);
            setActiveSection('curriculum');
          }}
          onSelectLab={(labId) => {
            setActiveLab(labId);
            setActiveSection('laboratories');
          }}
          onOpenChallenges={() => setActiveSection('challenges')}
          onOpenWorkspace={() => setActiveSection('workspace')}
        />

        <TutorDrawer
          open={tutorOpen}
          onClose={() => setTutorOpen(false)}
          levelTitle={currentLevel?.title ?? 'Neural Network Engineering'}
          lessonId={currentLesson.id}
          lessonTitle={
            activeSection === 'laboratories' || activeSection === 'workspace'
              ? simulationSnapshot?.title ?? 'Interactive Laboratory'
              : currentLesson.title
          }
          simulationSnapshot={simulationSnapshot}
          activeExecutionJobId={activeExecutionJobId}
        />
      </div>
    </QueryClientProvider>
  );
}
