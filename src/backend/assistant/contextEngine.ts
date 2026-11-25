import { UserRecord } from '../../db/users.ts';
import { ForbiddenError } from '../core/errors.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { listAssessments } from '../modules/assessment.ts';
import { getExperimentById } from '../modules/engineering.ts';
import {
  getLearnerCompetencies,
  getLearnerRecommendations,
  getLessonDetail,
} from '../modules/learning.ts';
import { getResearchProjectById, listResearchHypotheses } from '../modules/research.ts';
import {
  AssembledContextPackage,
  AssistantMode,
  AssistantTaskCategory,
  ContextRequestInput,
  ExplanationDepth,
} from './types.ts';

export async function assembleAuthorizedContext(params: {
  requester: UserRecord | null;
  requestId: string;
  mode: AssistantMode;
  explanationDepth: ExplanationDepth;
  taskType: AssistantTaskCategory;
  context?: ContextRequestInput;
  jobManager?: ExecutionJobManager;
}): Promise<AssembledContextPackage> {
  const ctxInput = params.context ?? {};
  const missingEvidence: string[] = [];

  // 1. Curriculum Context (public curriculum catalog)
  let learningContext: AssembledContextPackage['learningContext'] = {
    courseId: ctxInput.courseId || 'neural-network-engineering-academy',
    courseTitle: 'Neural Network Engineering Academy',
    labId: ctxInput.labId ?? undefined,
  };
  let hasLessonContext = false;

  if (ctxInput.lessonId) {
    try {
      const lesson = getLessonDetail(ctxInput.lessonId);
      learningContext = {
        courseId: ctxInput.courseId || 'neural-network-engineering-academy',
        courseTitle: 'Neural Network Engineering Academy',
        levelNumber: lesson.levelNumber,
        levelTitle: lesson.moduleId,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        objectives: lesson.sections.objectives.slice(0, 5),
        equation: lesson.sections.mathematicalFoundations.equation,
        labId: lesson.labId,
      };
      hasLessonContext = true;
    } catch {
      missingEvidence.push(`Lesson '${ctxInput.lessonId}' not found in curriculum catalog.`);
    }
  } else {
    missingEvidence.push('No specific lessonId supplied.');
  }

  // 2. Learner Context (authenticated learner competencies, assessments, recommendations)
  let learnerContext: AssembledContextPackage['learnerContext'] = {
    authenticated: Boolean(params.requester),
    userId: params.requester?.id ?? null,
    demonstratedCompetencies: [],
    recentAssessmentCount: 0,
    activeRecommendationsCount: 0,
  };
  let hasCompetencyHistory = false;

  if (params.requester) {
    const [comps, assessmentsList, recs] = await Promise.all([
      getLearnerCompetencies(params.requester).catch(() => []),
      listAssessments(params.requester, 20).catch(() => []),
      getLearnerRecommendations(params.requester).catch(() => []),
    ]);
    learnerContext = {
      authenticated: true,
      userId: params.requester.id,
      demonstratedCompetencies: comps.slice(0, 12).map((c) => ({
        conceptSlug: c.conceptSlug,
        competencyLevel: c.competencyLevel,
        evidenceCount: c.evidenceCount,
      })),
      recentAssessmentCount: assessmentsList.length,
      activeRecommendationsCount: recs.filter((r) => r.status === 'ACTIVE').length,
    };
    hasCompetencyHistory = comps.length > 0 || assessmentsList.length > 0;
  }

  // 3. Laboratory / Simulation Context (browser snapshot supplied by UI)
  const hasSimulationSnapshot = Boolean(
    ctxInput.simulationSnapshot && Object.keys(ctxInput.simulationSnapshot).length > 0
  );
  const laboratoryContext: AssembledContextPackage['laboratoryContext'] = {
    labId:
      ctxInput.labId ??
      (typeof ctxInput.simulationSnapshot?.labId === 'string'
        ? ctxInput.simulationSnapshot.labId
        : learningContext.labId),
    selectedComponent:
      ctxInput.selectedComponent ??
      (typeof ctxInput.simulationSnapshot?.selectedComponent === 'string'
        ? ctxInput.simulationSnapshot.selectedComponent
        : undefined),
    simulationSnapshot: hasSimulationSnapshot
      ? JSON.parse(JSON.stringify(ctxInput.simulationSnapshot).slice(0, 4000))
      : null,
  };

  // 4. Engineering Context (strictly verified resource ownership!)
  const engineeringContext: AssembledContextPackage['engineeringContext'] = {};
  let hasExecutionLogs = false;

  if (ctxInput.experimentId) {
    if (!params.requester) {
      throw new ForbiddenError('Authentication required to inspect experiment context.');
    }
    // getExperimentById enforces owner/admin check and throws 403 on cross-user IDOR!
    const exp = await getExperimentById(params.requester, ctxInput.experimentId);
    engineeringContext.experimentId = exp.id;
    engineeringContext.experimentTitle = exp.title;
    engineeringContext.datasetId = exp.datasetId;
    if (exp.codeSnapshot && !ctxInput.codeSnippet) {
      engineeringContext.codeSnippetExcerpt = exp.codeSnapshot.slice(0, 2000);
    }
  }

  if (ctxInput.executionJobId) {
    if (!params.requester) {
      throw new ForbiddenError('Authentication required to inspect execution job context.');
    }
    if (params.jobManager) {
      // jobManager.getJobResult enforces strict userId/admin ownership and throws 403 on cross-user IDOR!
      const bundle = await params.jobManager.getJobResult(
        ctxInput.executionJobId,
        params.requester.id,
        params.requester.role
      );
      engineeringContext.executionJobId = bundle.job.jobId;
      engineeringContext.jobState = bundle.job.state;
      engineeringContext.datasetId = bundle.job.datasetId;
      engineeringContext.datasetVersionId = bundle.job.datasetVersionId ?? undefined;
      engineeringContext.errorCategory = bundle.job.errorCategory;
      engineeringContext.errorSummary = bundle.job.errorSummary;
      engineeringContext.executionMetrics = bundle.job.executionMetrics as unknown as Record<
        string,
        unknown
      >;
      if (bundle.result?.stdout) {
        engineeringContext.stdoutExcerpt = bundle.result.stdout.slice(0, 1500);
      }
      if (bundle.result?.stderr) {
        engineeringContext.stderrExcerpt = bundle.result.stderr.slice(0, 1500);
      }
      if (!engineeringContext.stdoutExcerpt && bundle.logs.length > 0) {
        engineeringContext.stdoutExcerpt = bundle.logs
          .slice(-20)
          .map((l) => `[${l.logLevel}] ${l.message}`)
          .join('\n')
          .slice(0, 1500);
      }
      hasExecutionLogs = Boolean(
        engineeringContext.stdoutExcerpt ||
          engineeringContext.stderrExcerpt ||
          engineeringContext.errorSummary ||
          engineeringContext.jobState
      );
    } else {
      missingEvidence.push('Execution job manager unavailable to inspect job logs.');
    }
  }

  if (ctxInput.codeSnippet) {
    engineeringContext.codeSnippetExcerpt = ctxInput.codeSnippet.slice(0, 2500);
  }

  if (
    !hasExecutionLogs &&
    (params.mode === 'engineering' ||
      params.taskType === 'code_debugging' ||
      params.taskType === 'result_interpretation')
  ) {
    missingEvidence.push('No Python/PyTorch execution job logs attached; cannot confirm runtime failure.');
  }

  // 5. Research Context (strictly verified resource ownership!)
  const researchContext: AssembledContextPackage['researchContext'] = {};
  let hasResearchContext = false;

  if (ctxInput.researchProjectId) {
    if (!params.requester) {
      throw new ForbiddenError('Authentication required to inspect research project context.');
    }
    // Enforces ownership check -> 403 on cross-user IDOR!
    const project = await getResearchProjectById(params.requester, ctxInput.researchProjectId);
    const hyps = await listResearchHypotheses(params.requester, ctxInput.researchProjectId);
    researchContext.researchProjectId = project.id;
    researchContext.title = project.title;
    researchContext.researchQuestion = project.researchQuestion;
    researchContext.hypothesesCount = hyps.length;
    researchContext.hypothesesSummaries = hyps
      .slice(0, 5)
      .map((h) => `[${h.verdict}] ${h.statement.slice(0, 200)}`);
    hasResearchContext = true;
  }

  return {
    requestId: params.requestId,
    taskType: params.taskType,
    mode: params.mode,
    explanationDepth: params.explanationDepth,
    learningContext,
    learnerContext,
    laboratoryContext,
    engineeringContext,
    researchContext,
    evidenceCompleteness: {
      hasLessonContext,
      hasCompetencyHistory,
      hasSimulationSnapshot,
      hasExecutionLogs,
      hasResearchContext,
      missingEvidence,
    },
  };
}
