import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { ALL_LESSONS } from '../src/data/curriculum';
import {
  evaluateQuickKnowledgeCheck,
  getQuickKnowledgeCheckQuestions,
} from '../src/engine/quickKnowledgeCheck';
import { QuickKnowledgeCheckModal } from '../src/components/QuickKnowledgeCheckModal';
import { CurriculumWorkspace } from '../src/components/CurriculumWorkspace';
import { AcademyProgressState } from '../src/types/academy';

test('Quick Knowledge Check: all 17 lessons have valid material-grounded check questions and strict pass gating', () => {
  assert.equal(ALL_LESSONS.length, 17);
  const seenQuestionIds = new Set<string>();

  for (const lesson of ALL_LESSONS) {
    const questions = getQuickKnowledgeCheckQuestions(lesson);
    assert.ok(questions.length >= 2, `${lesson.id} should have at least 2 quick check questions`);

    for (const q of questions) {
      assert.ok(!seenQuestionIds.has(q.id), `Duplicate quick check question id: ${q.id}`);
      seenQuestionIds.add(q.id);
      assert.ok(q.conceptTag.trim().length > 0, `${q.id} missing conceptTag`);
      assert.ok(q.prompt.trim().length > 10, `${q.id} prompt too short`);
      assert.ok(q.options.length >= 3, `${q.id} needs >= 3 options`);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < q.options.length, `${q.id} invalid correctIndex`);
      assert.ok(q.explanation.trim().length > 10, `${q.id} explanation too short`);
    }

    // Partial submission must NOT pass
    const partialEval = evaluateQuickKnowledgeCheck(questions, {
      [questions[0].id]: questions[0].correctIndex,
    });
    assert.equal(partialEval.allAnswered, false);
    assert.equal(partialEval.passed, false);

    // Wrong answer on one question must block completion
    const wrongIdx = (questions[1].correctIndex + 1) % questions[1].options.length;
    const failedEval = evaluateQuickKnowledgeCheck(questions, {
      [questions[0].id]: questions[0].correctIndex,
      [questions[1].id]: wrongIdx,
    });
    assert.equal(failedEval.allAnswered, true);
    assert.equal(failedEval.passed, false);
    assert.equal(failedEval.correctCount, 1);
    assert.equal(failedEval.results[0].isCorrect, true);
    assert.equal(failedEval.results[1].isCorrect, false);

    // All correct answers unlock completion
    const allCorrectAnswers = Object.fromEntries(questions.map((q) => [q.id, q.correctIndex]));
    const passedEval = evaluateQuickKnowledgeCheck(questions, allCorrectAnswers);
    assert.equal(passedEval.allAnswered, true);
    assert.equal(passedEval.passed, true);
    assert.equal(passedEval.scorePct, 100);
  }
});

test('QuickKnowledgeCheckModal & CurriculumWorkspace SSR: renders accessible dialog, completion gate, and completed state', () => {
  const sampleLesson = ALL_LESSONS.find((l) => l.id === 'l7-backprop') ?? ALL_LESSONS[0];
  const sampleQuestions = getQuickKnowledgeCheckQuestions(sampleLesson);

  const closedHtml = renderToString(
    React.createElement(QuickKnowledgeCheckModal, {
      open: false,
      lesson: sampleLesson,
      onClose: () => {},
      onPassAndComplete: () => {},
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToString(
    React.createElement(QuickKnowledgeCheckModal, {
      open: true,
      lesson: sampleLesson,
      alreadyCompleted: false,
      onClose: () => {},
      onPassAndComplete: () => {},
    })
  );
  assert.ok(openHtml.includes('role="dialog"'));
  assert.ok(openHtml.includes('aria-modal="true"'));
  assert.ok(openHtml.includes('Quick Knowledge Check'));
  assert.ok(openHtml.includes('Backpropagation'));
  assert.ok(openHtml.includes('Check Answers'));
  assert.ok(!openHtml.includes('Mark Lesson as Completed'));

  const uncompletedProgress: AcademyProgressState = {
    lessons: {
      [sampleLesson.id]: {
        viewed: true,
        completed: false,
        quickCheckPassed: false,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
    },
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };

  const cwUncompletedHtml = renderToString(
    React.createElement(CurriculumWorkspace, {
      activeLessonId: sampleLesson.id,
      onSelectLesson: () => {},
      progress: uncompletedProgress,
      onMarkViewed: () => {},
      onMarkLessonCompleted: () => {},
      onMarkPracticalPassed: () => {},
      onSubmitQuizScore: () => {},
      simulationSnapshot: null,
      onSnapshotChange: () => {},
      onResearchReport: () => {},
    })
  );
  assert.ok(cwUncompletedHtml.includes('Mark Lesson as Completed'));
  assert.ok(cwUncompletedHtml.includes('Quick Check &amp; Complete Lesson'));

  const completedProgress: AcademyProgressState = {
    lessons: {
      [sampleLesson.id]: {
        viewed: true,
        completed: true,
        quickCheckPassed: true,
        practicalPassed: false,
        quizScore: null,
        mastered: false,
      },
    },
    completedChallenges: [],
    researchReportsCount: 0,
    researchDossier: [],
  };

  const cwCompletedHtml = renderToString(
    React.createElement(CurriculumWorkspace, {
      activeLessonId: sampleLesson.id,
      onSelectLesson: () => {},
      progress: completedProgress,
      onMarkViewed: () => {},
      onMarkLessonCompleted: () => {},
      onMarkPracticalPassed: () => {},
      onSubmitQuizScore: () => {},
      simulationSnapshot: null,
      onSnapshotChange: () => {},
      onResearchReport: () => {},
    })
  );
  assert.ok(cwCompletedHtml.includes('Lesson Completed'));
  assert.ok(cwCompletedHtml.includes('Review Quick Check'));
  assert.ok(cwCompletedHtml.includes('Unmark'));
});
