import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  X,
} from 'lucide-react';
import { LessonData } from '../types/academy';
import {
  evaluateQuickKnowledgeCheck,
  getQuickKnowledgeCheckQuestions,
} from '../engine/quickKnowledgeCheck';

interface QuickKnowledgeCheckModalProps {
  open: boolean;
  lesson: LessonData;
  alreadyCompleted?: boolean;
  onClose: () => void;
  onPassAndComplete: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const QuickKnowledgeCheckModal: React.FC<QuickKnowledgeCheckModalProps> = ({
  open,
  lesson,
  alreadyCompleted = false,
  onClose,
  onPassAndComplete,
}) => {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const questions = useMemo(
    () => getQuickKnowledgeCheckQuestions(lesson),
    [lesson]
  );

  useEffect(() => {
    if (!open) return;
    setSelectedAnswers({});
    setSubmitted(false);
  }, [open, lesson.id]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const evaluation = useMemo(
    () => evaluateQuickKnowledgeCheck(questions, selectedAnswers),
    [questions, selectedAnswers]
  );

  if (!open) return null;

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
    if (submitted) {
      setSubmitted(false);
    }
  };

  const handleCheckAnswers = () => {
    if (!evaluation.allAnswered) return;
    setSubmitted(true);
  };

  const handleResetIncorrect = () => {
    setSelectedAnswers((prev) => {
      const next: Record<string, number> = {};
      for (const res of evaluation.results) {
        if (res.isCorrect && res.selectedIndex !== null) {
          next[res.questionId] = res.selectedIndex;
        }
      }
      return next;
    });
    setSubmitted(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[6vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-knowledge-check-title"
    >
      <div
        className="w-full max-w-2xl studio-card overflow-hidden border-[1.5px] border-[var(--ink)] max-h-[86vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[var(--line)] bg-[var(--paper-2)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardCheck className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="quick-knowledge-check-title"
                className="font-display text-sm font-bold text-[var(--ink)] truncate"
              >
                Quick Knowledge Check
              </h2>
              <p className="text-[11px] font-mono text-[var(--muted)] truncate">
                Level {lesson.levelNumber} · {lesson.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-studio p-2 text-[var(--ink-2)] shrink-0"
            aria-label="Close quick knowledge check"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Context & Progress Strip */}
        <div className="px-5 py-2.5 border-b border-[var(--line)] bg-[var(--sheet)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)]">
            {alreadyCompleted
              ? 'Reviewing quick understanding check for this completed lesson.'
              : 'Verify your understanding of the current lesson material before marking it completed.'}
          </span>
          <span className="font-mono text-[11px] font-semibold text-[var(--muted)] tabular-nums shrink-0">
            {`${evaluation.answeredCount}/${evaluation.total} answered`}
          </span>
        </div>

        {/* Questions Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {questions.map((q, qIdx) => {
            const qResult = evaluation.results[qIdx];
            const selected = selectedAnswers[q.id];

            return (
              <div
                key={q.id}
                className="studio-card-inset p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--teal)]">
                    {`Check ${qIdx + 1} of ${questions.length} · ${q.conceptTag}`}
                  </span>
                  {submitted && qResult && (
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold ${
                        qResult.isCorrect ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {qResult.isCorrect ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          CORRECT
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          NEEDS REVIEW
                        </>
                      )}
                    </span>
                  )}
                </div>

                <p className="text-sm font-semibold text-[var(--ink)] leading-snug">
                  {q.prompt}
                </p>

                <div className="space-y-2">
                  {q.options.map((opt, oIdx) => {
                    const isSelected = selected === oIdx;
                    const isCorrectChoice = submitted && oIdx === q.correctIndex;
                    const isWrongSelected = submitted && isSelected && oIdx !== q.correctIndex;

                    let buttonStyle =
                      'border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink-2)] hover:border-[var(--ink)]';
                    if (isCorrectChoice && isSelected) {
                      buttonStyle =
                        'border-[1.5px] border-[var(--emerald)] bg-[var(--paper-2)] text-[var(--ink)] font-semibold';
                    } else if (isWrongSelected) {
                      buttonStyle =
                        'border-[1.5px] border-[var(--amber)] bg-[var(--paper-2)] text-[var(--ink)] font-semibold';
                    } else if (isSelected) {
                      buttonStyle = 'btn-pop font-semibold';
                    }

                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => handleSelectOption(q.id, oIdx)}
                        aria-pressed={isSelected}
                        className={`w-full min-h-[40px] rounded-lg px-3.5 py-2 text-left text-xs transition-colors flex items-start gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] ${buttonStyle}`}
                      >
                        <span className="font-mono font-bold text-[11px] mt-0.5 shrink-0">
                          {`${OPTION_LETTERS[oIdx] ?? String(oIdx + 1)}.`}
                        </span>
                        <span className="leading-relaxed">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {submitted && qResult && (
                  <div className="p-3 rounded-lg bg-[var(--sheet)] border border-[var(--line)] text-xs text-[var(--ink-2)] leading-relaxed">
                    <strong className="text-[var(--ink)]">
                      {qResult.isCorrect ? 'Why this holds: ' : 'Diagnostic Hint: '}
                    </strong>
                    {qResult.isCorrect
                      ? qResult.explanation
                      : 'Revisit the core mechanism and worked example in this lesson, then adjust your selection and re-verify.'}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--line)] bg-[var(--paper-2)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium flex items-center gap-2 min-w-0">
            {!submitted ? (
              <span className="text-[var(--muted)]">
                {evaluation.allAnswered
                  ? 'All checks answered. Verify your responses to unlock completion.'
                  : `Select an answer for all ${evaluation.total} questions to continue.`}
              </span>
            ) : evaluation.passed ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--emerald)] font-semibold tabular-nums">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {`Passed (${evaluation.correctCount}/${evaluation.total}) — understanding verified`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[var(--amber)] font-semibold tabular-nums">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {`${evaluation.correctCount}/${evaluation.total} correct — pass all checks before completing`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="btn-studio min-h-[40px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {submitted && !evaluation.passed ? 'Review Material' : 'Close'}
            </button>

            {!submitted && (
              <button
                type="button"
                onClick={handleCheckAnswers}
                disabled={!evaluation.allAnswered}
                className={`min-h-[40px] px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  evaluation.allAnswered
                    ? 'btn-pop'
                    : 'btn-studio opacity-50 cursor-not-allowed'
                }`}
              >
                Check Answers
              </button>
            )}

            {submitted && !evaluation.passed && (
              <button
                type="button"
                onClick={handleResetIncorrect}
                className="btn-pop min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                Try Again
              </button>
            )}

            {submitted && evaluation.passed && !alreadyCompleted && (
              <button
                type="button"
                onClick={() => {
                  onPassAndComplete();
                  onClose();
                }}
                className="btn-pop min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Mark Lesson as Completed
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
