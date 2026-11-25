import { FOUNDATIONAL_LEVELS } from './curriculumFoundations';
import { ADVANCED_LEVELS } from './curriculumAdvanced';
import { CurriculumLevel, LessonData } from '../types/academy';

export const CURRICULUM_LEVELS: CurriculumLevel[] = [
  ...FOUNDATIONAL_LEVELS,
  ...ADVANCED_LEVELS,
];

export const ALL_LESSONS: LessonData[] = CURRICULUM_LEVELS.flatMap((lvl) => lvl.lessons);

export function getLevelByNumber(num: number): CurriculumLevel | undefined {
  return CURRICULUM_LEVELS.find((l) => l.levelNumber === num);
}

export function getLessonById(id: string): LessonData | undefined {
  return ALL_LESSONS.find((l) => l.id === id);
}
