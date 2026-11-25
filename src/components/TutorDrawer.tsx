import React, { useState } from 'react';
import { SimulationSnapshot } from '../types/academy';
import { useAuth } from '../contexts/AuthContext';
import {
  AdaptiveRecommendationItem,
  createTutorConversation,
  fetchTutorRecommendations,
  listTutorConversations,
  loadTutorConversationMessages,
  searchAcademyKnowledge,
  sendTutorConversationMessage,
  sendTutorFeedback,
  submitTutorStructuredTask,
  TutorConversationRecord,
  TutorExplanationDepth,
  TutorOperatingMode,
  TutorSourceRef,
  TutorUncertaintySummary,
} from '../api/assistant';
import {
  BookOpen,
  Compass,
  History,
  Lightbulb,
  Loader2,
  Plus,
  Send,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  X,
} from 'lucide-react';

interface TutorDrawerProps {
  open: boolean;
  onClose: () => void;
  levelTitle: string;
  lessonId?: string;
  lessonTitle: string;
  simulationSnapshot: SimulationSnapshot | null;
  activeExecutionJobId?: string | null;
}

interface ChatMessage {
  id?: string;
  role: 'user' | 'model';
  text: string;
  taskType?: string | null;
  sources?: TutorSourceRef[];
  uncertainty?: TutorUncertaintySummary | null;
  warnings?: string[];
  feedbackSent?: 'HELPFUL' | 'UNHELPFUL' | null;
}

const MODE_LABELS: Array<{ id: TutorOperatingMode; label: string }> = [
  { id: 'learning', label: 'Learning' },
  { id: 'guided_experiment', label: 'Guided Lab' },
  { id: 'engineering', label: 'Engineering' },
  { id: 'research', label: 'Research' },
];

const DEPTH_LABELS: Array<{ id: TutorExplanationDepth; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'research', label: 'Research' },
];

export const TutorDrawer: React.FC<TutorDrawerProps> = ({
  open,
  onClose,
  levelTitle,
  lessonId,
  lessonTitle,
  simulationSnapshot,
  activeExecutionJobId,
}) => {
  const { firebaseUser, authFetch } = useAuth();
  const [input, setInput] = useState('');
  const [operatingMode, setOperatingMode] = useState<TutorOperatingMode>('learning');
  const [explanationDepth, setExplanationDepth] = useState<TutorExplanationDepth>('intermediate');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [recentConversations, setRecentConversations] = useState<TutorConversationRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [hintLevel, setHintLevel] = useState<number>(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [recommendations, setRecommendations] = useState<AdaptiveRecommendationItem[]>([]);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const contextBannerParts = [
    lessonTitle,
    simulationSnapshot?.selectedComponent
      ? `Component: ${simulationSnapshot.selectedComponent}`
      : null,
    simulationSnapshot ? 'Live snapshot attached' : 'No simulation snapshot',
    activeExecutionJobId ? `Job: ${activeExecutionJobId}` : null,
  ].filter(Boolean);

  const ensureConversation = async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    if (conversationId) return conversationId;
    const conv = await createTutorConversation(authFetch, {
      mode: operatingMode,
      explanationDepth,
      lessonId: lessonId ?? null,
      title: `${lessonTitle}`.slice(0, 120),
    });
    setConversationId(conv.id);
    return conv.id;
  };

  const sendQuestion = async (
    questionText: string,
    overrideMode?: TutorOperatingMode
  ) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const activeMode = overrideMode ?? operatingMode;
    setErrorMsg(null);
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);

    try {
      const snapshotPayload = simulationSnapshot
        ? (simulationSnapshot as unknown as Record<string, unknown>)
        : null;

      if (firebaseUser) {
        const convId = await ensureConversation();
        if (convId) {
          const turn = await sendTutorConversationMessage(authFetch, convId, {
            message: trimmed,
            mode: activeMode,
            explanationDepth,
            context: {
              lessonId: lessonId ?? null,
              labId: simulationSnapshot?.labId ?? null,
              selectedComponent: simulationSnapshot?.selectedComponent ?? null,
              executionJobId: activeExecutionJobId ?? null,
              simulationSnapshot: snapshotPayload,
            },
          });
          setMessages((prev) => [
            ...prev,
            {
              id: turn.assistantMessage.id,
              role: 'model',
              text: turn.assistantMessage.content,
              taskType: turn.assistantMessage.taskType,
              sources: turn.assistantMessage.sourceReferences,
              uncertainty: turn.assistantMessage.uncertaintySummary,
              warnings: turn.warnings,
            },
          ]);
          return;
        }
      }

      // Guest or stateless fallback to /api/assistant (Document 10 single-turn pipeline)
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          mode: activeMode,
          explanationDepth,
          levelTitle,
          lessonId: lessonId ?? null,
          lessonTitle,
          selectedComponent: simulationSnapshot?.selectedComponent ?? 'Current Lesson Concept',
          simulationSnapshot,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        // Also surface verified knowledge base retrieval when AI generation key is not configured
        try {
          const refs = await searchAcademyKnowledge(authFetch, trimmed, lessonId ?? null);
          if (refs.length > 0) {
            setMessages((prev) => [
              ...prev,
              {
                role: 'model',
                text: `${data?.error || 'AI generation unavailable.'}\n\nRetrieved Verified Academy Reference (${refs[0].title}):\n${refs[0].excerpt}`,
                sources: refs,
              },
            ]);
            return;
          }
        } catch {
          // fall through to standard error display
        }
        throw new Error(data?.error || `Request failed (${response.status})`);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: data.answer,
          taskType: data.taskType ?? null,
          sources: Array.isArray(data.sourceReferences) ? data.sourceReferences : [],
          uncertainty: data.uncertaintySummary ?? null,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
        },
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach assistant.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const requestProgressiveHint = async () => {
    if (loading) return;
    const nextLvl = hintLevel >= 5 ? 1 : hintLevel + 1;
    setHintLevel(nextLvl);
    setErrorMsg(null);
    setLoading(true);
    try {
      if (firebaseUser) {
        const convId = await ensureConversation();
        const task = await submitTutorStructuredTask(authFetch, {
          taskType: 'progressive_hint',
          mode: operatingMode,
          conversationId: convId,
          inputPayload: {
            hintLevel: nextLvl,
            lessonId: lessonId ?? null,
            labId: simulationSnapshot?.labId ?? null,
            topic: simulationSnapshot?.selectedComponent ?? lessonTitle,
          },
          context: {
            lessonId: lessonId ?? null,
            labId: simulationSnapshot?.labId ?? null,
          },
        });
        const hint = task.outputPayload.hint as {
          stageLabel: string;
          hintText: string;
          evidenceCategory: string;
        };
        setMessages((prev) => [
          ...prev,
          {
            role: 'model',
            taskType: 'progressive_hint',
            text: `${hint.stageLabel}\n\n${hint.hintText}`,
            uncertainty: {
              verifiedFacts: [`Curriculum/Lab hint tier ${nextLvl}/5 (${hint.evidenceCategory})`],
              observedEvidence: [],
              inferredReasoning: [],
              hypotheses: [],
              unknowns: [],
            },
          },
        ]);
      } else {
        const refs = await searchAcademyKnowledge(
          authFetch,
          `${lessonTitle} ${simulationSnapshot?.selectedComponent ?? ''}`,
          lessonId ?? null
        );
        setMessages((prev) => [
          ...prev,
          {
            role: 'model',
            taskType: 'progressive_hint',
            text:
              refs[0]
                ? `Hint Level ${nextLvl}/5 · Grounded Curriculum Excerpt (${refs[0].title}):\n${refs[0].excerpt}`
                : 'Sign in to unlock full 5-tier progressive tutoring hints tracked against your competency evidence.',
            sources: refs,
          },
        ]);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to retrieve progressive hint.');
    } finally {
      setLoading(false);
    }
  };

  const requestProblemDecomposition = async () => {
    if (loading) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      if (!firebaseUser) {
        setErrorMsg('Sign in to run structured engineering problem decomposition against authorized context.');
        return;
      }
      const convId = await ensureConversation();
      const task = await submitTutorStructuredTask(authFetch, {
        taskType: 'problem_decomposition',
        mode: 'engineering',
        conversationId: convId,
        inputPayload: {
          problemDescription:
            input.trim() || `Diagnose behavior in ${lessonTitle} (${simulationSnapshot?.selectedComponent ?? 'network'})`,
        },
        context: {
          lessonId: lessonId ?? null,
          labId: simulationSnapshot?.labId ?? null,
          executionJobId: activeExecutionJobId ?? null,
          simulationSnapshot: simulationSnapshot
            ? (simulationSnapshot as unknown as Record<string, unknown>)
            : null,
        },
      });
      const plan = task.outputPayload.decomposition as {
        problemStatement: string;
        missingInformation: string[];
        inversionQuestions: string[];
        subproblems: Array<{ subsystem: string; diagnosticCheck: string }>;
      };
      const lines = [
        `Structured Problem Decomposition: ${plan.problemStatement}`,
        plan.missingInformation.length > 0
          ? `Unknowns / Missing Evidence:\n- ${plan.missingInformation.join('\n- ')}`
          : '',
        `Diagnostic Checklist:\n${plan.subproblems
          .slice(0, 5)
          .map((s) => `• ${s.subsystem}: ${s.diagnosticCheck}`)
          .join('\n')}`,
        `Inversion Questions:\n- ${plan.inversionQuestions.slice(0, 2).join('\n- ')}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      setMessages((prev) => [
        ...prev,
        { role: 'model', taskType: 'problem_decomposition', text: lines },
      ]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decompose problem.');
    } finally {
      setLoading(false);
    }
  };

  const toggleRecommendations = async () => {
    const next = !showRecommendations;
    setShowRecommendations(next);
    if (next && firebaseUser) {
      try {
        const res = await fetchTutorRecommendations(authFetch);
        setRecommendations(res.recommendations);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load recommendations.');
      }
    }
  };

  const handleFeedback = async (idx: number, rating: 'HELPFUL' | 'UNHELPFUL') => {
    const target = messages[idx];
    if (!target || target.feedbackSent) return;
    setMessages((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, feedbackSent: rating } : m))
    );
    if (!firebaseUser) return;
    try {
      await sendTutorFeedback(authFetch, {
        conversationId,
        messageId: target.id ?? null,
        rating,
        category: target.taskType ?? 'general',
      });
    } catch {
      // keep UI responsive
    }
  };

  const toggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next && firebaseUser) {
      try {
        const list = await listTutorConversations(authFetch);
        setRecentConversations(list);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load conversation history.');
      }
    }
  };

  const resumeConversation = async (convId: string) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await loadTutorConversationMessages(authFetch, convId);
      setConversationId(data.conversation.id);
      setOperatingMode(data.conversation.mode);
      setExplanationDepth(data.conversation.explanationDepth);
      setMessages(
        data.messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            id: m.id,
            role: m.role === 'assistant' ? 'model' : 'user',
            text: m.content,
            taskType: m.taskType,
            sources: m.sourceReferences,
            uncertainty: m.uncertaintySummary,
          }))
      );
      setShowHistory(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to resume conversation.');
    } finally {
      setLoading(false);
    }
  };

  const startNewSession = () => {
    setConversationId(null);
    setMessages([]);
    setHintLevel(0);
    setErrorMsg(null);
    setShowHistory(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]">
      <div className="w-full max-w-lg h-full bg-[var(--card)] border-l border-[var(--line-strong)] flex flex-col shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[var(--line)] bg-[var(--paper-2)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[var(--ink)]">
              Contextual Engineering Tutor
            </h2>
            <p className="text-[11px] text-[var(--muted)] truncate">
              Using context: {contextBannerParts.join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void toggleHistory()}
              className="btn-studio p-1.5 text-[var(--ink-2)]"
              aria-label="Conversation history"
              title="Resume prior conversations"
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={startNewSession}
              className="btn-studio p-1.5 text-[var(--ink-2)]"
              aria-label="New session"
              title="Start new conversation"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-studio p-1.5 text-[var(--ink-2)]"
              aria-label="Close tutor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Operating Mode & Explanation Depth Controls */}
        <div className="px-5 py-3 border-b border-[var(--line)] space-y-2.5 bg-[var(--sheet)]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Operating Mode">
              {MODE_LABELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setOperatingMode(m.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                    operatingMode === m.id
                      ? 'bg-[var(--pop-bg)] border-[var(--ink)] text-[var(--ink)]'
                      : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Explanation Depth"
              value={explanationDepth}
              onChange={(e) => setExplanationDepth(e.target.value as TutorExplanationDepth)}
              className="px-2 py-1 rounded text-[11px] border border-[var(--line-strong)] bg-[var(--card)] text-[var(--ink)]"
            >
              {DEPTH_LABELS.map((d) => (
                <option key={d.id} value={d.id}>
                  Depth: {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => void requestProgressiveHint()}
              className="btn-studio px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5"
            >
              <Lightbulb className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
              <span className="truncate">
                Progressive Hint ({hintLevel > 0 ? `L${hintLevel}/5` : 'Start'})
              </span>
            </button>
            <button
              type="button"
              onClick={() => void requestProblemDecomposition()}
              className="btn-studio px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5"
            >
              <Wrench className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
              <span className="truncate">Decompose Failure</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void sendQuestion(
                  'Break down the key equation here, define every symbol, and link it to the live parameters.',
                  'learning'
                )
              }
              className="btn-studio px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
              <span className="truncate">Break Down Symbols</span>
            </button>
            <button
              type="button"
              onClick={() => void toggleRecommendations()}
              className="btn-studio px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
              <span className="truncate">Next-Step Plan</span>
            </button>
          </div>
        </div>

        {/* Saved Conversation History Panel */}
        {showHistory && (
          <div className="px-5 py-3 border-b border-[var(--line)] bg-[var(--paper-2)] space-y-2 max-h-44 overflow-y-auto">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Saved Tutor Sessions
            </div>
            {!firebaseUser ? (
              <p className="text-xs text-[var(--muted)]">
                Sign in to save and resume multi-turn tutoring sessions across devices.
              </p>
            ) : recentConversations.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No saved sessions yet.</p>
            ) : (
              recentConversations.slice(0, 5).map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => void resumeConversation(conv.id)}
                  className="w-full text-left studio-card-inset p-2 text-xs hover:border-[var(--ink)] transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium text-[var(--ink)]">{conv.title}</span>
                  <span className="text-[10px] text-[var(--muted)] shrink-0">
                    {conv.mode} · {conv.explanationDepth}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Adaptive Recommendations Panel */}
        {showRecommendations && (
          <div className="px-5 py-3 border-b border-[var(--line)] bg-[var(--paper-2)] space-y-2 max-h-48 overflow-y-auto">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
              Adaptive Learning Recommendations
            </div>
            {!firebaseUser ? (
              <p className="text-xs text-[var(--muted)]">
                Sign in to compute personalized recommendations from your demonstrated competency evidence.
              </p>
            ) : recommendations.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">Loading recommendations...</p>
            ) : (
              recommendations.slice(0, 4).map((rec) => (
                <div key={rec.id} className="studio-card-inset p-2.5 text-xs space-y-1">
                  <div className="font-semibold text-[var(--teal)]">
                    [{rec.recommendationType}] {rec.targetId}
                  </div>
                  <p className="text-[var(--ink-2)] leading-snug">{rec.explanation}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="text-xs text-[var(--ink-2)] leading-relaxed space-y-3">
              <p>
                Ask about any equation, symbol, gradient calculation, execution failure, or experimental design. Responses distinguish verified evidence from hypotheses and unknowns.
              </p>
              {simulationSnapshot && (
                <div className="studio-card-inset p-3 font-mono text-[11px] space-y-1">
                  <div className="font-semibold text-[var(--teal)]">Attached Live Snapshot</div>
                  {Object.entries(simulationSnapshot.summaryMetrics).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-[var(--muted)]">{k}</span>
                      <span className="font-semibold text-[var(--ink)]">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl text-xs leading-relaxed space-y-2 ${
                msg.role === 'user'
                  ? 'ml-8 bg-[var(--pop-bg)] border-[1.5px] border-[var(--ink)] text-[var(--ink)] font-medium whitespace-pre-wrap'
                  : 'mr-2 studio-card-inset text-[var(--ink)]'
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.text}</div>

              {msg.role === 'model' && msg.sources && msg.sources.length > 0 && (
                <div className="pt-2 border-t border-[var(--line)] space-y-1">
                  <div className="text-[10px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                    Verified Academy Sources
                  </div>
                  {msg.sources.slice(0, 3).map((src, sIdx) => (
                    <div key={sIdx} className="text-[11px] text-[var(--teal)] truncate">
                      • {src.title} (v{src.version} · {src.verificationStatus})
                    </div>
                  ))}
                </div>
              )}

              {msg.role === 'model' &&
                msg.uncertainty &&
                (msg.uncertainty.observedEvidence.length > 0 ||
                  msg.uncertainty.unknowns.length > 0) && (
                  <div className="pt-2 border-t border-[var(--line)] text-[11px] text-[var(--muted)] space-y-0.5">
                    {msg.uncertainty.observedEvidence.length > 0 && (
                      <div>
                        <span className="font-semibold text-[var(--ink-2)]">Observed:</span>{' '}
                        {msg.uncertainty.observedEvidence.join('; ')}
                      </div>
                    )}
                    {msg.uncertainty.unknowns.length > 0 && (
                      <div>
                        <span className="font-semibold text-[var(--ink-2)]">Missing Evidence:</span>{' '}
                        {msg.uncertainty.unknowns[0]}
                      </div>
                    )}
                  </div>
                )}

              {msg.role === 'model' && (
                <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                  <span>{msg.taskType ? `Task: ${msg.taskType}` : 'Tutor reply'}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleFeedback(idx, 'HELPFUL')}
                      className={`p-1 rounded border ${
                        msg.feedbackSent === 'HELPFUL'
                          ? 'border-[var(--teal)] text-[var(--teal)]'
                          : 'border-transparent hover:border-[var(--line)]'
                      }`}
                      aria-label="Mark helpful"
                    >
                      <ThumbsUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFeedback(idx, 'UNHELPFUL')}
                      className={`p-1 rounded border ${
                        msg.feedbackSent === 'UNHELPFUL'
                          ? 'border-rose-500 text-rose-500'
                          : 'border-transparent hover:border-[var(--line)]'
                      }`}
                      aria-label="Mark unhelpful"
                    >
                      <ThumbsDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Assembling authorized context &amp; validating evidence...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Input Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion(input);
          }}
          className="p-4 border-t border-[var(--line)] bg-[var(--paper-2)] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about symbols, gradients, or bugs..."
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--line-strong)] bg-[var(--sheet)] text-[var(--ink)] placeholder:text-[var(--muted-2)] focus:outline-none focus:border-[var(--ink)]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn-pop p-2 disabled:opacity-50"
            aria-label="Send question"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
