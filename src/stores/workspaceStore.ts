import { create } from 'zustand';
import { CURRICULUM_LEVELS } from '../data/curriculum';
import { LabId, NavSection } from '../types/academy';

export type WorkspacePresetId = 'learning' | 'simulation' | 'coding' | 'training' | 'research';

export interface WorkspaceStoreState {
  activeSection: NavSection;
  activeLessonId: string;
  activeLab: LabId;
  workspacePreset: WorkspacePresetId;
  activeExecutionJobId: string | null;
  leftPanelCollapsed: boolean;
  rightPanelCollapsed: boolean;
  isOnline: boolean;
  tutorOpen: boolean;
  searchOpen: boolean;

  setActiveSection: (section: NavSection) => void;
  setActiveLessonId: (lessonId: string) => void;
  setActiveLab: (labId: LabId) => void;
  setActiveExecutionJobId: (jobId: string | null) => void;
  setTutorOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;
  resetPanelLayout: () => void;
  applyWorkspacePreset: (preset: WorkspacePresetId) => void;
}

const DEFAULT_LESSON_ID = CURRICULUM_LEVELS[0].lessons[0].id;

export const useWorkspaceStore = create<WorkspaceStoreState>((set) => ({
  activeSection: 'overview',
  activeLessonId: DEFAULT_LESSON_ID,
  activeLab: 'neuron',
  workspacePreset: 'learning',
  activeExecutionJobId: null,
  leftPanelCollapsed: false,
  rightPanelCollapsed: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  tutorOpen: false,
  searchOpen: false,

  setActiveSection: (activeSection) => set({ activeSection }),
  setActiveLessonId: (activeLessonId) => set({ activeLessonId }),
  setActiveLab: (activeLab) => set({ activeLab }),
  setActiveExecutionJobId: (activeExecutionJobId) => set({ activeExecutionJobId }),
  setTutorOpen: (tutorOpen) => set({ tutorOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setOnlineStatus: (isOnline) => set({ isOnline }),
  toggleLeftPanel: () => set((s) => ({ leftPanelCollapsed: !s.leftPanelCollapsed })),
  toggleRightPanel: () => set((s) => ({ rightPanelCollapsed: !s.rightPanelCollapsed })),
  resetPanelLayout: () => set({ leftPanelCollapsed: false, rightPanelCollapsed: false }),

  applyWorkspacePreset: (preset) => {
    switch (preset) {
      case 'learning':
        set({
          workspacePreset: 'learning',
          activeSection: 'curriculum',
          leftPanelCollapsed: false,
          rightPanelCollapsed: false,
        });
        break;
      case 'simulation':
        set({
          workspacePreset: 'simulation',
          activeSection: 'laboratories',
          activeLab: 'simulation-engine',
          leftPanelCollapsed: false,
          rightPanelCollapsed: false,
        });
        break;
      case 'coding':
        set({
          workspacePreset: 'coding',
          activeSection: 'workspace',
          leftPanelCollapsed: false,
          rightPanelCollapsed: false,
        });
        break;
      case 'training':
        set({
          workspacePreset: 'training',
          activeSection: 'laboratories',
          activeLab: 'training-failure',
          leftPanelCollapsed: false,
          rightPanelCollapsed: false,
        });
        break;
      case 'research':
        set({
          workspacePreset: 'research',
          activeSection: 'laboratories',
          activeLab: 'research-lab',
          leftPanelCollapsed: false,
          rightPanelCollapsed: false,
        });
        break;
    }
  },
}));
