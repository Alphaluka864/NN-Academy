import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { ALL_LESSONS } from '../src/data/curriculum';
import {
  ACHIEVEMENT_BADGES,
  evaluateAchievementBadges,
} from '../src/engine/badges';
import { BadgesSection } from '../src/components/BadgesSection';
import { ProgressSection } from '../src/components/ChallengesAndProgress';
import { AcademyProgressState } from '../src/types/academy';

test('Badges Engine: all 8 achievement badges reference valid lessons and enforce milestone/mastery criteria', () => {
  const validLessonIds = new Set(ALL_LESSONS.map((l) => l.id));
  assert.equal(ACHIEVEMENT_BADGES.length, 8);

  for (const badge of ACHIEVEMENT_BADGES) {
    assert.ok(badge.requiredLessonIds.length >= 1, `${badge.id} must require >= 1 lesson`);
    for (const lid of badge.requiredLessonIds) {
      assert.ok(validLessonIds.has(lid), `${badge.id} references unknown lesson ${lid}`);
    }
  }

  // 1. Empty progress unlocks 0 badges
  const emptyProgress: AcademyProgressState = {
    lessons: {},
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };
  const emptyEval = evaluateAchievementBadges(emptyProgress);
  assert.equal(emptyEval.unlockedCount, 0);
  assert.equal(emptyEval.totalCount, 8);
  assert.equal(emptyEval.completionPct, 0);

  // 2. Completing Levels 0-1 unlocks Neural Novice; completing Level 7 without mastery keeps Backprop Master locked
  const noviceProgress: AcademyProgressState = {
    lessons: {
      'l0-foundations': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
      'l1-linalg-calc': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
      'l7-backprop': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: 60,
        mastered: false,
      },
    },
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };
  const noviceEval = evaluateAchievementBadges(noviceProgress);
  const neuralNovice = noviceEval.badges.find((b) => b.id === 'neural-novice');
  const backpropMaster = noviceEval.badges.find((b) => b.id === 'backprop-master');
  assert.equal(neuralNovice?.unlocked, true);
  assert.equal(neuralNovice?.progressCurrent, 2);
  assert.equal(neuralNovice?.progressPct, 100);
  assert.equal(backpropMaster?.unlocked, false);
  assert.equal(backpropMaster?.progressCurrent, 0);
  assert.equal(noviceEval.unlockedCount, 1);

  // 3. Mastering Level 7 unlocks Backprop Master
  const backpropProgress: AcademyProgressState = {
    ...noviceProgress,
    lessons: {
      ...noviceProgress.lessons,
      'l7-backprop': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: true,
        quizScore: 100,
        mastered: true,
      },
    },
  };
  const bpEval = evaluateAchievementBadges(backpropProgress);
  assert.equal(bpEval.badges.find((b) => b.id === 'backprop-master')?.unlocked, true);
  assert.equal(bpEval.unlockedCount, 2);

  // 4. Mastering all 17 lessons unlocks all 8 badges
  const fullProgress: AcademyProgressState = {
    lessons: Object.fromEntries(
      ALL_LESSONS.map((l) => [
        l.id,
        {
          viewed: true,
          completed: true,
          quickCheckPassed: true,
          practicalPassed: true,
          quizScore: 95,
          mastered: true,
        },
      ])
    ),
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };
  const fullEval = evaluateAchievementBadges(fullProgress);
  assert.equal(fullEval.unlockedCount, 8);
  assert.equal(fullEval.completionPct, 100);
});

test('BadgesSection & ProgressSection SSR: renders Neural Novice, Backprop Master, unlocked counts, and filter controls', () => {
  const partialProgress: AcademyProgressState = {
    lessons: {
      'l0-foundations': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
      'l1-linalg-calc': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
      'l7-backprop': {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: true,
        quizScore: 90,
        mastered: true,
      },
    },
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };

  const badgesHtml = renderToString(
    React.createElement(BadgesSection, {
      progress: partialProgress,
      onOpenLesson: () => {},
    })
  );
  assert.ok(badgesHtml.includes('Milestone Achievement Badges'));
  assert.ok(badgesHtml.includes('Neural Novice'));
  assert.ok(badgesHtml.includes('Backprop Master'));
  assert.ok(badgesHtml.includes('2 / 8 Unlocked'));
  assert.ok(badgesHtml.includes('Unlocked'));
  assert.ok(badgesHtml.includes('Locked'));

  const progressHtml = renderToString(
    React.createElement(ProgressSection, {
      progress: partialProgress,
      onOpenLesson: () => {},
      onOpenLab: () => {},
      onResetProgress: () => {},
    })
  );
  assert.ok(progressHtml.includes('Milestone Achievement Badges'));
  assert.ok(progressHtml.includes('Neural Novice'));
  assert.ok(progressHtml.includes('Backprop Master'));
});
