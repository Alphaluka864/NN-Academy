import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AuthRequest, TokenVerifierFn, UserSyncFn, createAuthMiddleware } from '../../../middleware/auth.ts';
import { ForbiddenError, ValidationError } from '../../core/errors.ts';
import { parseIdempotencyKey, runWithIdempotency } from '../../core/idempotency.ts';
import { observability } from '../../core/observability.ts';
import { createRateLimiter } from '../../core/rateLimit.ts';
import { parseCollectionQuery, sendEnvelope, sliceWithCursor } from '../../core/response.ts';
import { ExecutionJobManager } from '../../execution/jobManager.ts';
import { validateProjectFilesAndEntrypoint } from '../../execution/isolationPolicy.ts';
import {
  APPROVED_JOB_TYPES,
  buildReproducibilityMetadata,
  listRuntimeProfilesWithAvailability,
  probeHostRuntimeCapabilities,
  resolveRuntimeConfiguration,
} from '../../execution/runtimeProfiles.ts';
import {
  probePythonCapabilities,
  runParameterizedTrainingWorker,
} from '../../execution/workerRunner.ts';
import { generateOpenApiSpec } from './openapi.ts';
import {
  adminGetSystemHealth,
  adminListAuditEvents,
  adminListExecutionJobs,
  adminListUsers,
  adminUpdateUserStatus,
} from '../../modules/admin.ts';
import {
  getIdentityProfile,
  listUserSessions,
  logoutCurrentSession,
  patchIdentityProfile,
  patchUserPreferences,
  revokeUserSession,
} from '../../modules/identity.ts';
import {
  addConceptPrerequisite,
  getConceptCompetencyEvidence,
  getConceptDetail,
  getCourseDetail,
  getCurriculumCatalog,
  getCurriculumGovernanceSummary,
  getGlossaryTermById,
  getLearnerCompetencies,
  getLearnerProgress,
  getLearnerRecommendations,
  getLessonConcepts,
  getLessonDetail,
  getModuleDetail,
  listCourseModules,
  listCoursesCatalog,
  listLessonProgressRecords,
  listModuleLessons,
  recordCompetencyEvidence,
  saveLearnerProgress,
  searchGlossaryTerms,
  updateSingleLessonProgress,
  validateCurriculumIntegrity,
} from '../../modules/learning.ts';
import {
  addNotebookEntry,
  completeLaboratorySession,
  createNotebook,
  deleteNotebookEntry,
  getLaboratoryDescriptor,
  getLaboratorySession,
  getNotebookById,
  listLaboratoryDescriptors,
  listNotebookEntries,
  listNotebooks,
  NotebookEntryType,
  startLaboratorySession,
  updateLaboratorySession,
  updateNotebook,
  updateNotebookEntry,
} from '../../modules/laboratory.ts';
import {
  compareSimulationWithPythonWorker,
  computeAuthoritativeForwardPass,
  verifySimulationPrediction,
} from '../../modules/simulation.ts';
import {
  completeArtifactUpload,
  createDataset,
  createDatasetVersion,
  createExperiment,
  createModelVersion,
  deleteArtifact,
  deleteExperiment,
  downloadArtifact,
  duplicateExperiment,
  getArtifactMetadata,
  getDatasetById,
  getDatasetVersionById,
  getDatasetVersionStatistics,
  getExperimentById,
  getModelById,
  getModelEvaluationById,
  getModelVersionById,
  grantDatasetAccess,
  listArtifacts,
  listDatasets,
  listDatasetVersions,
  listExperimentPredictions,
  listExperimentResults,
  listExperiments,
  listModels,
  listModelVersionsAndEvaluations,
  loadAuthorizedDatasetVersionPayload,
  recordExperimentResult,
  recordModelEvaluation,
  registerModel,
  requestArtifactUpload,
  stageArtifactUpload,
  storeArtifact,
  submitExperimentPrediction,
  updateDatasetMetadata,
  updateExperiment,
  validateDatasetVersion,
} from '../../modules/engineering.ts';
import {
  addHypothesisToProject,
  addResearchQuestion,
  createResearchProject,
  getResearchExperimentLinkById,
  getResearchProjectById,
  linkExperimentToResearchProject,
  listResearchExperiments,
  listResearchHypotheses,
  listResearchProjects,
  listResearchQuestions,
  updateResearchProject,
} from '../../modules/research.ts';
import {
  getChallengeAttemptById,
  getChallengeDetail,
  listAssessments,
  listChallengeAttempts,
  listChallengeHints,
  listChallengesCatalog,
  recordAssessment,
  requestAttemptHint,
  submitChallengeAttempt,
} from '../../modules/assessment.ts';
import {
  createConversation,
  generateAdaptiveLearningRecommendations,
  generateContextualTutorReply,
  getAssistantTaskById,
  getConversationMessages,
  getUserDailyModelUsage,
  invokeControlledTool,
  knowledgeBase,
  listConversations,
  listRecentEvaluations,
  listSupportedToolsMetadata,
  recordAssistantFeedback,
  runAssistantEvaluationSuite,
  submitAssistantTask,
  submitConversationMessage,
} from '../../modules/assistant.ts';
import {
  attachRunArtifact,
  cancelExperimentRun,
  createExperimentComparison,
  createExperimentRun,
  createReproductionAttempt,
  getExperimentComparison,
  getExperimentRunDetail,
  getReproductionAttempt,
  getRunReproducibility,
  listExperimentRuns,
  listExperimentTags,
  listRunArtifacts,
  listRunMetrics,
  recordRunMetricsBatch,
  retryExperimentRun,
  reviseRunManifest,
  searchTrackedExperiments,
  setExperimentTags,
  verifyRunArtifactIntegrity,
} from '../../modules/experimentTracking.ts';
import {
  evaluateLiveReleaseReadiness,
  getQualityOverview,
  triggerAuditedQualityVerification,
} from '../../modules/quality.ts';
import {
  DEPLOYMENT_ARCHITECTURE_OVERVIEW,
  getLiveOperationsTelemetry,
  getLivenessProbe,
  getReadinessProbe,
  runLiveSmokeVerification,
} from '../../modules/operations.ts';
import { getDeliveryPlanOverview } from '../../../engine/deliveryGovernance.ts';
import {
  evaluateLiveDeliveryReadiness,
  runCoreMvpLoopVerification,
} from '../../modules/delivery.ts';
import { getDocument18StandardsOverview } from '../../../engine/repositoryStandards.ts';
import { runLiveRepositoryStandardsAudit } from '../../modules/standards.ts';
import { getDocument19RunbookOverview } from '../../../engine/devEnvironmentRunbook.ts';
import {
  evaluateLiveEnvironmentRunbook,
  runLiveEnvironmentPreflightVerification,
} from '../../modules/environment.ts';
import { getDocument20GovernanceOverview } from '../../../engine/productGovernance.ts';
import {
  evaluateFeatureProposalRequest,
  evaluateLiveProductGovernance,
  runAuditedReleaseGovernanceGate,
} from '../../modules/productGovernance.ts';
import {
  ExperimentConfigurationInput,
  ExperimentRunStatus,
  ExperimentRunType,
  LabId,
} from '../../../types/academy.ts';

function parseWithSchema<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ValidationError('Invalid request payload.', result.error.flatten());
  }
  return result.data;
}

const asyncHandler =
  (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthRequest, res, next)).catch(next);
  };

const executionRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 40,
  scope: 'executions',
});

const assistantRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  scope: 'assistant',
});

const ExecutePythonSchema = z.object({
  clientJobId: z.string().max(48).optional(),
  experimentId: z.string().max(64).optional(),
  executionType: z.enum(['python_execution', 'pytorch_execution']).optional(),
  jobType: z
    .enum([
      'python_script',
      'numerical_experiment',
      'model_training',
      'model_evaluation',
      'dataset_analysis',
      'model_inference',
      'benchmark',
    ])
    .optional(),
  code: z.string(),
  files: z.record(z.string(), z.string()).optional(),
  entrypoint: z.string().max(120).optional(),
  runtime: z
    .object({
      profileId: z.string().max(64).optional(),
      accelerator: z.enum(['cpu', 'gpu']).optional(),
    })
    .optional(),
  configuration: z
    .object({
      timeoutSeconds: z.coerce.number().min(0.25).max(120).optional(),
      cpuLimit: z.coerce.number().positive().max(8).optional(),
      memoryLimitMb: z.coerce.number().min(64).max(8192).optional(),
    })
    .optional(),
  inputs: z
    .object({
      datasetVersionId: z.string().uuid().optional(),
    })
    .optional(),
  reproducibility: z
    .object({
      randomSeed: z.coerce.number().int().min(1).max(1000000).optional(),
    })
    .optional(),
  datasetId: z.enum(['xor', 'circle', 'moons', 'spiral', 'linear']).default('xor'),
  sampleCount: z.coerce.number().min(20).max(240).default(80),
  noise: z.coerce.number().min(0).max(0.4).default(0.08),
  seed: z.coerce.number().min(1).max(10000).default(42),
  timeoutMs: z.coerce.number().min(250).max(60000).optional(),
  saveCheckpointArtifact: z.boolean().optional(),
});

const CreateExperimentSchema = z.object({
  labId: z.string().min(1).max(64),
  researchProjectId: z.string().max(64).nullable().optional(),
  title: z.string().min(1).max(160),
  objective: z.string().max(2000).optional(),
  hypothesis: z.string().max(2000).optional(),
  executionType: z
    .enum(['browser_simulation', 'python_execution', 'pytorch_execution', 'pre_recorded_demonstration'])
    .optional(),
  datasetId: z.string().max(64).optional(),
  datasetVersion: z.string().max(32).optional(),
  modelConfig: z.record(z.string(), z.unknown()).optional(),
  hyperparameters: z.record(z.string(), z.unknown()).optional(),
  codeSnapshot: z.string().max(25000).optional(),
  seed: z.coerce.number().int().min(1).max(1000000).optional(),
  runtimeEnvironment: z.string().max(120).optional(),
  results: z.record(z.string(), z.unknown()).nullable().optional(),
  status: z.enum(['DRAFT', 'COMPLETED', 'FAILED']).optional(),
});

const StoreArtifactSchema = z.object({
  experimentId: z.string().max(64).nullable().optional(),
  jobId: z.string().max(64).nullable().optional(),
  kind: z.enum(['checkpoint', 'pytorch_export', 'metrics_curve', 'report', 'dataset_snapshot']),
  filename: z.string().min(1).max(96),
  mimeType: z.string().max(120).optional(),
  content: z.string().min(1).max(512000),
});

const RegisterModelSchema = z.object({
  experimentId: z.string().max(64).nullable().optional(),
  name: z.string().min(1).max(120),
  architectureTopology: z.string().min(1).max(120),
  framework: z.string().max(64).optional(),
  parameterCount: z.coerce.number().int().min(0).optional(),
  checkpointArtifactId: z.string().max(64).nullable().optional(),
  metrics: z.record(z.string(), z.unknown()).optional(),
});

const ProgressPutSchema = z.object({
  lessons: z.record(z.string(), z.unknown()).default({}),
  completedChallenges: z.array(z.string()).default([]),
  researchReportsCount: z.coerce.number().int().min(0).default(0),
  researchDossier: z.array(z.unknown()).default([]),
  labProgression: z.record(z.string(), z.unknown()).default({}),
  labNotebooks: z.record(z.string(), z.unknown()).default({}),
});

const CreateProjectSchema = z.object({
  title: z.string().min(1).max(160),
  researchQuestion: z.string().min(1).max(2000),
  baselineSummary: z.string().max(2000).optional(),
});

const CreateHypothesisSchema = z.object({
  statement: z.string().min(1).max(2000),
  experimentDesign: z.string().min(1).max(2000),
  verdict: z.enum(['OPEN', 'SUPPORTED', 'INCONCLUSIVE', 'REFUTED', 'CONFOUNDED', 'VERIFIED']).optional(),
  evidenceSummary: z.string().max(2000).optional(),
});

const RecordAssessmentSchema = z.object({
  lessonOrLabId: z.string().min(1).max(64),
  kind: z.enum(['quiz', 'practical_code', 'prediction', 'lab_mastery']),
  score: z.coerce.number().min(0).max(100),
  passed: z.boolean(),
  evidence: z.record(z.string(), z.unknown()).optional(),
});

const VerifySimulationSchema = z.object({
  labId: z.string().min(1).max(64),
  values: z.record(z.string(), z.number()),
  predictedValue: z.number().optional(),
});

export function createV1Router(options?: {
  tokenVerifier?: TokenVerifierFn;
  userSync?: UserSyncFn;
  jobManager?: ExecutionJobManager;
  reconcileOnBoot?: boolean;
}) {
  const router = express.Router();
  const { requireAuth, optionalAuth, requireRole } = createAuthMiddleware({
    verifyToken: options?.tokenVerifier,
    syncUser: options?.userSync,
  });
  const jobManager = options?.jobManager ?? new ExecutionJobManager();
  if (options?.reconcileOnBoot !== false) {
    void jobManager.reconcileInterruptedJobs();
  }

  async function prepareExecutionSubmission(
    req: AuthRequest,
    parsed: z.infer<typeof ExecutePythonSchema>
  ) {
    const principalKey = req.dbUser
      ? `user:${req.dbUser.id}`
      : `anon:${req.ip || 'local'}`;
    const caps = await probeHostRuntimeCapabilities();
    const requestedTimeoutMs =
      parsed.configuration?.timeoutSeconds !== undefined
        ? Math.round(parsed.configuration.timeoutSeconds * 1000)
        : parsed.timeoutMs;
    const policy = resolveRuntimeConfiguration({
      caps,
      jobType: parsed.jobType,
      executionType: parsed.executionType,
      runtimeProfileId: parsed.runtime?.profileId,
      accelerator: parsed.runtime?.accelerator,
      requestedCpuLimit: parsed.configuration?.cpuLimit,
      requestedMemoryLimitMb: parsed.configuration?.memoryLimitMb,
      requestedTimeoutMs,
      requesterRole: req.dbUser?.role,
    });
    const { normalizedEntrypoint, normalizedFiles } = validateProjectFilesAndEntrypoint({
      code: parsed.code,
      files: parsed.files,
      entrypoint: parsed.entrypoint,
    });
    const datasetVersionId = parsed.inputs?.datasetVersionId ?? null;
    const mountedDataset = datasetVersionId
      ? await loadAuthorizedDatasetVersionPayload(req.dbUser, datasetVersionId)
      : null;
    const effectiveSeed = parsed.reproducibility?.randomSeed ?? parsed.seed;
    const reproducibility = buildReproducibilityMetadata({
      code: parsed.code,
      files: normalizedFiles,
      policy,
      caps,
      seed: effectiveSeed,
      datasetVersionId,
      datasetChecksumSha256: mountedDataset?.sha256 ?? null,
    });
    return {
      principalKey,
      policy,
      normalizedEntrypoint,
      normalizedFiles,
      datasetVersionId,
      mountedDataset,
      effectiveSeed,
      reproducibility,
    };
  }

  // 1. Health & Auth Session
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      apiVersion: 'v1',
      architecture: 'modular-monolith',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  router.get('/health/live', (_req, res) => {
    res.status(200).json(getLivenessProbe());
  });

  router.get(
    '/health/ready',
    asyncHandler(async (_req, res) => {
      const readiness = await getReadinessProbe(jobManager);
      res.status(readiness.httpStatus).json({
        ok: readiness.ok,
        status: readiness.status,
        environment: readiness.environment,
        environmentValid: readiness.environmentValid,
        dependencies: readiness.dependencies,
        evaluatedAt: readiness.evaluatedAt,
      });
    })
  );

  router.get(
    '/openapi.json',
    optionalAuth,
    (req: AuthRequest, res) => {
      const includeAdmin =
        req.query.scope === 'all' &&
        (req.dbUser?.role === 'admin' || req.dbUser?.role === 'instructor');
      res.json(generateOpenApiSpec({ includeAdmin }));
    }
  );

  router.get('/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>Neural Network Engineering Academy — API Docs</title>
<style>body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;background:#090d16;color:#e2e8f0}a{color:#38bdf8}pre{background:#111827;padding:1rem;border-radius:8px;overflow:auto}</style>
</head>
<body>
<h1>Neural Network Engineering Academy — API v1</h1>
<p>OpenAPI 3.1.0 Specification: <a href="/api/v1/openapi.json">/api/v1/openapi.json</a></p>
<div id="summary">Loading specification...</div>
<script>
fetch('/api/v1/openapi.json').then(r=>r.json()).then(spec=>{
  const el=document.getElementById('summary');
  const routes=Object.keys(spec.paths||{});
  el.textContent='OpenAPI '+spec.openapi+' — '+routes.length+' documented paths';
});
</script>
</body>
</html>`);
  });

  router.get(
    '/auth/session',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await getIdentityProfile(req.dbUser!);
      res.json({ authenticated: true, user: profile });
    })
  );

  router.get(
    '/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await getIdentityProfile(req.dbUser!);
      sendEnvelope(res, req, { user: profile });
    })
  );

  router.post(
    '/auth/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      await logoutCurrentSession(req.dbUser!, req.sessionToken);
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'AUTH_LOGOUT',
        resourceType: 'user_session',
        resourceId: String(req.dbUser!.id),
        outcome: 'SUCCESS',
      });
      sendEnvelope(res, req, { loggedOut: true });
    })
  );

  router.get(
    '/auth/sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sessions = await listUserSessions(req.dbUser!);
      sendEnvelope(res, req, sessions);
    })
  );

  router.delete(
    '/auth/sessions/:sessionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      await revokeUserSession(req.dbUser!, String(req.params.sessionId));
      sendEnvelope(res, req, { revoked: true, sessionId: String(req.params.sessionId) });
    })
  );

  router.get(
    '/users/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await getIdentityProfile(req.dbUser!);
      sendEnvelope(res, req, { user: profile });
    })
  );

  router.patch(
    '/users/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const rawBody = (req.body ?? {}) as Record<string, unknown>;
      if ('role' in rawBody || 'status' in rawBody || 'uid' in rawBody || 'id' in rawBody) {
        throw new ForbiddenError(
          'Forbidden: role, account status, and immutable identity fields cannot be modified by user self-service.'
        );
      }
      const parsed = parseWithSchema(
        z
          .object({
            displayName: z.string().min(1).max(150).nullable().optional(),
            username: z.string().min(2).max(100).regex(/^[a-zA-Z0-9._-]+$/).nullable().optional(),
            preferences: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
        rawBody
      );
      const updated = await patchIdentityProfile(req.dbUser!, parsed);
      res.json({
        user: updated,
        data: { user: updated },
        meta: { request_id: req.correlationId ?? null },
      });
    })
  );

  router.get(
    '/users/me/preferences',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await getIdentityProfile(req.dbUser!);
      sendEnvelope(res, req, { preferences: profile.preferences });
    })
  );

  router.patch(
    '/users/me/preferences',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({ preferences: z.record(z.string(), z.unknown()) }),
        req.body
      );
      const updated = await patchUserPreferences(req.dbUser!, parsed.preferences);
      sendEnvelope(res, req, { preferences: updated.preferences, user: updated });
    })
  );

  router.get(
    '/users/me/competencies',
    requireAuth,
    asyncHandler(async (req, res) => {
      const competencies = await getLearnerCompetencies(req.dbUser!);
      sendEnvelope(res, req, competencies);
    })
  );

  // 2. Curriculum & Learning Progress
  router.get('/curriculum', (_req, res) => {
    res.json(getCurriculumCatalog());
  });

  router.get('/curriculum/governance', (req, res) => {
    sendEnvelope(res, req, getCurriculumGovernanceSummary());
  });

  router.post(
    '/curriculum/validate',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          extraLevelEdges: z
            .array(
              z.object({
                levelNumber: z.coerce.number().int().min(0).max(50),
                prereqLevelNumber: z.coerce.number().int().min(0).max(50),
              })
            )
            .optional(),
        }),
        req.body ?? {}
      );
      const report = validateCurriculumIntegrity(parsed.extraLevelEdges);
      sendEnvelope(res, req, report);
    })
  );

  router.get(
    '/progress',
    requireAuth,
    asyncHandler(async (req, res) => {
      const progress = await getLearnerProgress(req.dbUser!.id);
      res.json({ progress });
    })
  );

  router.put(
    '/progress',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(ProgressPutSchema, req.body);
      const saved = await saveLearnerProgress(req.dbUser!.id, parsed);
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'PROGRESS_SYNC',
        resourceType: 'learning_progress',
        resourceId: String(req.dbUser!.id),
        outcome: 'SUCCESS',
      });
      res.json({ progress: saved });
    })
  );

  // 3. Laboratories & Simulations
  router.get('/laboratories', (_req, res) => {
    res.json({ laboratories: listLaboratoryDescriptors() });
  });

  router.get('/laboratories/:labId', (req, res) => {
    const lab = getLaboratoryDescriptor(req.params.labId as LabId);
    if (!lab) {
      res.status(404).json({ error: 'Laboratory not found.', code: 'NOT_FOUND' });
      return;
    }
    res.json({ laboratory: lab });
  });

  router.post(
    '/simulations/verify',
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(VerifySimulationSchema, req.body);
      const result = verifySimulationPrediction({
        labId: parsed.labId as LabId,
        values: parsed.values,
        predictedValue: parsed.predictedValue,
      });
      res.json(result);
    })
  );

  // 4. Datasets
  router.get(
    '/datasets',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const items = await listDatasets(req.dbUser);
      res.json({ datasets: items });
    })
  );

  // 5. Execution Jobs & Document 09 Runtime Profiles
  router.get(
    '/execution-runtimes',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const caps = await probeHostRuntimeCapabilities();
      const profiles = listRuntimeProfilesWithAvailability(caps);
      sendEnvelope(res, req, {
        capabilities: caps,
        profiles,
        jobTypes: APPROVED_JOB_TYPES,
        isolationControls: {
          networkEgress: 'disabled',
          filesystem: 'read-only workspace & inputs, isolated write-only outputs via nna_io',
          nonRootUser: '65534:65534',
          astGate: 'enabled across all workspace .py files',
          restrictedBuiltins: 'open/eval/exec/compile removed; custom _safe_import allowlist',
          rlimits: ['RLIMIT_CPU', 'RLIMIT_DATA', 'RLIMIT_FSIZE', 'RLIMIT_NOFILE'],
        },
      });
    })
  );

  router.get(
    '/execution-workers',
    optionalAuth,
    (req: AuthRequest, res) => {
      const principalKey = req.dbUser
        ? `user:${req.dbUser.id}`
        : `anon:${req.ip || 'local'}`;
      sendEnvelope(res, req, jobManager.getWorkerPoolStatus(principalKey));
    }
  );

  router.get(
    '/executions/capabilities',
    asyncHandler(async (_req, res) => {
      const caps = await probePythonCapabilities();
      res.json(caps);
    })
  );

  router.get(
    '/executions',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const limit = Number(req.query.limit ?? 25);
      const result = await jobManager.listJobs(
        req.dbUser?.id ?? null,
        req.dbUser?.role,
        Number.isFinite(limit) ? limit : 25
      );
      res.json(result);
    })
  );

  router.post(
    '/executions',
    optionalAuth,
    executionRateLimiter,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const parsed = parseWithSchema(ExecutePythonSchema, {
        ...body,
        code: typeof body.code === 'string' ? body.code : '',
      });
      const prep = await prepareExecutionSubmission(req, parsed);

      try {
        const { job, payload } = await jobManager.executePythonJob({
          clientJobId: parsed.clientJobId,
          userId: req.dbUser?.id ?? null,
          principalKey: prep.principalKey,
          experimentId: parsed.experimentId ?? null,
          correlationId: req.correlationId ?? 'unknown',
          executionType: parsed.executionType ?? 'python_execution',
          jobType: prep.policy.jobType,
          code: parsed.code,
          files: prep.normalizedFiles,
          entrypoint: prep.normalizedEntrypoint,
          datasetId: parsed.datasetId,
          datasetVersionId: prep.datasetVersionId,
          mountedDataset: prep.mountedDataset,
          sampleCount: parsed.sampleCount,
          noise: parsed.noise,
          seed: prep.effectiveSeed,
          timeoutMs: prep.policy.timeoutMs,
          policy: prep.policy,
          reproducibility: prep.reproducibility,
        });

        let checkpointArtifactId: string | null = null;
        if (req.dbUser && parsed.saveCheckpointArtifact !== false && payload.exportedModel) {
          const artifact = await storeArtifact(req.dbUser, {
            experimentId: parsed.experimentId ?? null,
            jobId: job.jobId,
            kind: 'checkpoint',
            filename: `${job.jobId}-checkpoint.json`,
            mimeType: 'application/json',
            content: JSON.stringify(payload.exportedModel, null, 2),
          });
          checkpointArtifactId = artifact.id;
        }

        const collectedArtifacts: Array<Record<string, unknown>> = [];
        if (payload.collectedOutputs && payload.collectedOutputs.length > 0) {
          for (const out of payload.collectedOutputs) {
            let storedId: string | null = null;
            if (req.dbUser) {
              const artifact = await storeArtifact(req.dbUser, {
                experimentId: parsed.experimentId ?? null,
                jobId: job.jobId,
                kind: out.kind,
                filename: out.filename,
                mimeType: out.mimeType,
                content: Buffer.from(out.contentBase64, 'base64'),
              });
              storedId = artifact.id;
            }
            collectedArtifacts.push({
              id: storedId,
              filename: out.filename,
              kind: out.kind,
              mimeType: out.mimeType,
              sizeBytes: out.sizeBytes,
              sha256: out.sha256,
              contentBase64: storedId ? undefined : out.contentBase64,
            });
          }
        }

        await observability.recordAuditEvent({
          userId: req.dbUser?.id ?? null,
          correlationId: req.correlationId ?? 'unknown',
          action: 'EXECUTION_RUN',
          resourceType: 'execution_job',
          resourceId: job.jobId,
          outcome: payload.exception ? 'ERROR' : 'SUCCESS',
          metadata: {
            datasetId: parsed.datasetId,
            datasetVersionId: prep.datasetVersionId,
            runtimeProfileId: job.runtimeProfileId,
            jobType: job.jobType,
            state: job.state,
            durationMs: payload.durationMs,
            peakMemoryKb: payload.peakMemoryKb,
          },
        });

        res.json({
          ...payload,
          jobId: job.jobId,
          correlationId: job.correlationId,
          jobType: job.jobType,
          runtimeProfileId: job.runtimeProfileId,
          runtimeImageDigest: job.runtimeImageDigest,
          datasetVersionId: job.datasetVersionId,
          lifecycleState: job.state,
          stateHistory: job.stateHistory,
          resourceLimits: job.resourceLimits,
          reproducibility: job.reproducibility,
          executionMetrics: job.executionMetrics,
          checkpointArtifactId,
          collectedArtifacts,
        });
      } catch (err: unknown) {
        const jobErr = err as { job?: { jobId: string; state: string; stateHistory: unknown[] }; httpStatus?: number; message?: string };
        if (jobErr?.job) {
          res.status(jobErr.httpStatus ?? 500).json({
            error: jobErr.message || 'Execution failed.',
            jobId: jobErr.job.jobId,
            correlationId: req.correlationId,
            lifecycleState: jobErr.job.state,
            stateHistory: jobErr.job.stateHistory,
          });
          return;
        }
        throw err;
      }
    })
  );

  router.post(
    '/executions/train',
    optionalAuth,
    executionRateLimiter,
    asyncHandler(async (req, res) => {
      const TrainSchema = z.object({
        dataset: z.enum(['xor', 'circle', 'moons']).default('xor'),
        hiddenUnits: z.coerce.number().min(2).max(16).default(6),
        epochs: z.coerce.number().min(5).max(150).default(40),
        learningRate: z.coerce.number().min(0.005).max(1.0).default(0.08),
        optimizer: z.enum(['adam', 'sgd']).default('adam'),
        activation: z.enum(['tanh', 'relu', 'sigmoid']).default('tanh'),
        seed: z.coerce.number().min(1).max(10000).default(42),
      });
      const parsed = parseWithSchema(TrainSchema, req.body ?? {});
      const result = await runParameterizedTrainingWorker(parsed);
      res.json(result);
    })
  );

  router.get(
    '/executions/:jobId',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const job = await jobManager.getJob(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      res.json(job);
    })
  );

  router.post(
    '/executions/:jobId/cancel',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const job = jobManager.cancelJob(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      res.json({ ok: true, job });
    })
  );

  // 6. Experiments & Document 14 Search / Tags
  router.get(
    '/experiments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const hasDoc14Filters =
        req.query.tracked === 'true' ||
        typeof req.query.status === 'string' ||
        typeof req.query.tag === 'string' ||
        typeof req.query.datasetId === 'string' ||
        typeof req.query.projectId === 'string' ||
        typeof req.query.q === 'string' ||
        typeof req.query.from === 'string' ||
        typeof req.query.to === 'string' ||
        typeof req.query.isBaseline === 'string';

      if (hasDoc14Filters) {
        const result = await searchTrackedExperiments(req.dbUser!, {
          limit: Number(req.query.limit ?? 25),
          offset: Number(req.query.offset ?? 0),
          labId: typeof req.query.labId === 'string' ? req.query.labId : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          tag: typeof req.query.tag === 'string' ? req.query.tag : undefined,
          datasetId: typeof req.query.datasetId === 'string' ? req.query.datasetId : undefined,
          projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
          q: typeof req.query.q === 'string' ? req.query.q : undefined,
          from: typeof req.query.from === 'string' ? req.query.from : undefined,
          to: typeof req.query.to === 'string' ? req.query.to : undefined,
          isBaseline: req.query.isBaseline === 'true',
        });
        res.json(result);
        return;
      }

      const result = await listExperiments(req.dbUser!, {
        limit: Number(req.query.limit ?? 25),
        offset: Number(req.query.offset ?? 0),
        labId: typeof req.query.labId === 'string' ? req.query.labId : undefined,
      });
      res.json(result);
    })
  );

  router.get(
    '/experiments/tags',
    requireAuth,
    asyncHandler(async (req, res) => {
      const tags = await listExperimentTags(req.dbUser!);
      sendEnvelope(res, req, { tags });
    })
  );

  router.post(
    '/experiments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(CreateExperimentSchema, req.body);
      const experiment = await createExperiment(req.dbUser!, parsed);
      res.setHeader('ETag', `"${experiment.version}"`);
      res.status(201).json({ experiment });
    })
  );

  router.get(
    '/experiments/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const experiment = await getExperimentById(req.dbUser!, String(req.params.id));
      res.setHeader('ETag', `"${experiment.version}"`);
      res.json({ experiment });
    })
  );

  router.patch(
    '/experiments/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          title: z.string().min(1).max(160).optional(),
          objective: z.string().max(2000).optional(),
          hypothesis: z.string().max(2000).optional(),
          modelConfig: z.record(z.string(), z.unknown()).optional(),
          hyperparameters: z.record(z.string(), z.unknown()).optional(),
          results: z.record(z.string(), z.unknown()).optional(),
          status: z.enum(['DRAFT', 'COMPLETED', 'FAILED']).optional(),
        }),
        req.body ?? {}
      );
      const rawIfMatch = req.headers['if-match'];
      let expectedVersion: number | undefined;
      if (typeof rawIfMatch === 'string' && rawIfMatch.trim()) {
        const cleaned = rawIfMatch.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
        const num = Number(cleaned);
        if (!Number.isInteger(num) || num < 1) {
          throw new ValidationError('Invalid If-Match version header.');
        }
        expectedVersion = num;
      }
      const experiment = await updateExperiment(
        req.dbUser!,
        String(req.params.id),
        parsed,
        expectedVersion
      );
      res.setHeader('ETag', `"${experiment.version}"`);
      sendEnvelope(res, req, { experiment });
    })
  );

  router.post(
    '/experiments/:id/duplicate',
    requireAuth,
    asyncHandler(async (req, res) => {
      const experiment = await duplicateExperiment(req.dbUser!, String(req.params.id));
      res.setHeader('ETag', `"${experiment.version}"`);
      sendEnvelope(res, req, { experiment }, { statusCode: 201 });
    })
  );

  router.delete(
    '/experiments/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      await deleteExperiment(req.dbUser!, String(req.params.id));
      res.json({ ok: true });
    })
  );

  // 7. Object-Stored Artifacts
  router.get(
    '/artifacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await listArtifacts(req.dbUser!, Number(req.query.limit ?? 30));
      res.json({ artifacts: items });
    })
  );

  router.post(
    '/artifacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(StoreArtifactSchema, req.body);
      const artifact = await storeArtifact(req.dbUser!, parsed);
      res.status(201).json({ artifact });
    })
  );

  router.get(
    '/artifacts/:id/download',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { meta, data } = await downloadArtifact(req.dbUser!, String(req.params.id));
      res.setHeader('Content-Type', meta.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${meta.filename}"`);
      res.setHeader('X-Artifact-Sha256', meta.sha256);
      res.send(data);
    })
  );

  // 8. Model Registry
  router.get(
    '/models',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await listModels(req.dbUser!, Number(req.query.limit ?? 30));
      res.json({ models: items });
    })
  );

  router.post(
    '/models',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(RegisterModelSchema, req.body);
      const model = await registerModel(req.dbUser!, parsed);
      res.status(201).json({ model });
    })
  );

  // 9. Research Projects & Hypotheses
  router.get(
    '/research/projects',
    requireAuth,
    asyncHandler(async (req, res) => {
      const projects = await listResearchProjects(req.dbUser!);
      res.json({ projects });
    })
  );

  router.post(
    '/research/projects',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(CreateProjectSchema, req.body);
      const project = await createResearchProject(req.dbUser!, parsed);
      res.status(201).json({ project });
    })
  );

  router.post(
    '/research/projects/:id/hypotheses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(CreateHypothesisSchema, req.body);
      const hypothesis = await addHypothesisToProject(
        req.dbUser!,
        String(req.params.id),
        parsed
      );
      res.status(201).json({ hypothesis });
    })
  );

  // 10. Assessments
  router.get(
    '/assessments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await listAssessments(req.dbUser!, Number(req.query.limit ?? 50));
      res.json({ assessments: items });
    })
  );

  router.post(
    '/assessments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(RecordAssessmentSchema, req.body);
      const assessment = await recordAssessment(req.dbUser!, parsed);
      res.status(201).json({ assessment });
    })
  );

  // 11. Document 10: Contextual AI Assistant, RAG, Tool Gateway & Intelligent Tutoring
  const AssistantContextSchema = z
    .object({
      courseId: z.string().max(120).nullable().optional(),
      lessonId: z.string().max(120).nullable().optional(),
      labId: z.string().max(64).nullable().optional(),
      experimentId: z.string().max(64).nullable().optional(),
      executionJobId: z.string().max(64).nullable().optional(),
      researchProjectId: z.string().max(64).nullable().optional(),
      datasetVersionId: z.string().uuid().nullable().optional(),
      selectedComponent: z.string().max(120).nullable().optional(),
      codeSnippet: z.string().max(5000).nullable().optional(),
      simulationSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .optional();

  router.post(
    '/assistant',
    optionalAuth,
    assistantRateLimiter,
    asyncHandler(async (req, res) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(new Error('Request timed out after 35s'));
      }, 35000);
      res.on('close', () => {
        if (!res.writableFinished && !controller.signal.aborted) {
          controller.abort(new Error('Client disconnected'));
        }
      });

      try {
        const result = await generateContextualTutorReply({
          ...(req.body ?? {}),
          requester: req.dbUser ?? null,
          jobManager,
          correlationId: req.correlationId,
          abortSignal: controller.signal,
        });
        res.json(result);
      } finally {
        clearTimeout(timeoutId);
      }
    })
  );

  router.post(
    '/assistant/conversations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          mode: z.enum(['learning', 'guided_experiment', 'engineering', 'research']).optional(),
          explanationDepth: z
            .enum(['beginner', 'intermediate', 'advanced', 'research'])
            .optional(),
          courseId: z.string().max(120).nullable().optional(),
          lessonId: z.string().max(120).nullable().optional(),
          researchProjectId: z.string().max(64).nullable().optional(),
          title: z.string().min(1).max(200).optional(),
        }),
        req.body ?? {}
      );
      const conversation = await createConversation(req.dbUser!, parsed);
      sendEnvelope(res, req, { conversation }, { statusCode: 201 });
    })
  );

  router.get(
    '/assistant/conversations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const conversations = await listConversations(req.dbUser!, Number(req.query.limit ?? 25));
      sendEnvelope(res, req, { conversations });
    })
  );

  router.get(
    '/assistant/conversations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = await getConversationMessages(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, data);
    })
  );

  router.get(
    '/assistant/conversations/:id/messages',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = await getConversationMessages(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { messages: data.messages, conversation: data.conversation });
    })
  );

  router.post(
    '/assistant/conversations/:id/messages',
    requireAuth,
    assistantRateLimiter,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          message: z.string().min(1).max(4000),
          mode: z.enum(['learning', 'guided_experiment', 'engineering', 'research']).optional(),
          explanationDepth: z
            .enum(['beginner', 'intermediate', 'advanced', 'research'])
            .optional(),
          context: AssistantContextSchema,
        }),
        req.body ?? {}
      );

      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(new Error('Request timed out after 35s'));
      }, 35000);
      res.on('close', () => {
        if (!res.writableFinished && !controller.signal.aborted) {
          controller.abort(new Error('Client disconnected'));
        }
      });

      try {
        const result = await submitConversationMessage({
          requester: req.dbUser!,
          conversationId: String(req.params.id),
          message: parsed.message,
          mode: parsed.mode,
          explanationDepth: parsed.explanationDepth,
          context: parsed.context,
          jobManager,
          correlationId: req.correlationId,
          abortSignal: controller.signal,
        });
        sendEnvelope(res, req, result, { statusCode: 201 });
      } finally {
        clearTimeout(timeoutId);
      }
    })
  );

  router.post(
    '/assistant/feedback',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          conversationId: z.string().uuid().nullable().optional(),
          messageId: z.string().uuid().nullable().optional(),
          rating: z.enum(['HELPFUL', 'UNHELPFUL', 'INCORRECT']),
          category: z.string().max(60).optional(),
          comment: z.string().max(2000).optional(),
        }),
        req.body ?? {}
      );
      const feedback = await recordAssistantFeedback(req.dbUser!, parsed);
      sendEnvelope(res, req, { feedback }, { statusCode: 201 });
    })
  );

  router.get(
    '/assistant/recommendations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = await generateAdaptiveLearningRecommendations(req.dbUser!);
      sendEnvelope(res, req, data);
    })
  );

  router.post(
    '/assistant/tasks',
    requireAuth,
    assistantRateLimiter,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          taskType: z.enum([
            'progressive_hint',
            'problem_decomposition',
            'retrieval_check',
            'math_verify',
            'adaptive_recommendations',
            'evaluation_benchmark',
          ]),
          mode: z.enum(['learning', 'guided_experiment', 'engineering', 'research']).optional(),
          conversationId: z.string().uuid().nullable().optional(),
          inputPayload: z.record(z.string(), z.unknown()).default({}),
          context: AssistantContextSchema,
        }),
        req.body ?? {}
      );
      const task = await submitAssistantTask({
        requester: req.dbUser!,
        taskType: parsed.taskType,
        mode: parsed.mode,
        conversationId: parsed.conversationId,
        inputPayload: parsed.inputPayload,
        context: parsed.context,
        jobManager,
        correlationId: req.correlationId,
      });
      sendEnvelope(res, req, { task }, { statusCode: 201 });
    })
  );

  router.get(
    '/assistant/tasks/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const task = await getAssistantTaskById(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { task });
    })
  );

  router.get(
    '/assistant/knowledge/search',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        throw new ValidationError('Query parameter q is required.');
      }
      const references = await knowledgeBase.search({
        query: q,
        authenticated: Boolean(req.dbUser),
        preferredLessonId:
          typeof req.query.lessonId === 'string' ? req.query.lessonId : null,
        preferredLabId: typeof req.query.labId === 'string' ? req.query.labId : null,
        topK: Number(req.query.topK ?? 4),
      });
      sendEnvelope(res, req, {
        query: q,
        references,
        knowledgeStats: knowledgeBase.getStats(),
      });
    })
  );

  router.get('/assistant/tools', optionalAuth, (req: AuthRequest, res) => {
    sendEnvelope(res, req, { tools: listSupportedToolsMetadata() });
  });

  router.post(
    '/assistant/tools/invoke',
    requireAuth,
    assistantRateLimiter,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          toolName: z.string().min(1).max(100),
          input: z.record(z.string(), z.unknown()).default({}),
          conversationId: z.string().uuid().nullable().optional(),
          confirmWrite: z.boolean().optional(),
        }),
        req.body ?? {}
      );
      const out = await invokeControlledTool({
        toolName: parsed.toolName,
        input: parsed.input,
        requester: req.dbUser!,
        conversationId: parsed.conversationId,
        confirmWrite: parsed.confirmWrite,
        correlationId: req.correlationId,
        jobManager,
      });
      sendEnvelope(res, req, out);
    })
  );

  router.post(
    '/assistant/evaluations/run',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const report = await runAssistantEvaluationSuite();
      sendEnvelope(res, req, report, { statusCode: 201 });
    })
  );

  router.get(
    '/assistant/usage',
    requireAuth,
    asyncHandler(async (req, res) => {
      const usage = await getUserDailyModelUsage(req.dbUser!.id);
      sendEnvelope(res, req, usage);
    })
  );

  router.get(
    '/assistant/evaluations',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const items = await listRecentEvaluations(Number(req.query.limit ?? 20));
      sendEnvelope(res, req, { evaluations: items });
    })
  );

  // 12. Document 06 Normalized Domain Endpoints
  router.post(
    '/curriculum/concepts/prerequisites',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({ conceptSlug: z.string().min(1), prerequisiteSlug: z.string().min(1) }),
        req.body
      );
      const edge = await addConceptPrerequisite(parsed.conceptSlug, parsed.prerequisiteSlug);
      res.status(201).json({ prerequisite: edge });
    })
  );

  router.get(
    '/competencies',
    requireAuth,
    asyncHandler(async (req, res) => {
      const competencies = await getLearnerCompetencies(req.dbUser!);
      res.json({ competencies });
    })
  );

  router.post(
    '/competencies/evidence',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          conceptSlug: z.string().min(1),
          evidenceType: z.string().min(1),
          sourceId: z.string().min(1),
          independentPerformance: z.boolean().default(true),
          score: z.coerce.number().min(0).max(100),
          metadata: z.record(z.string(), z.unknown()).optional(),
        }),
        req.body
      );
      const result = await recordCompetencyEvidence(req.dbUser!, parsed);
      res.status(201).json(result);
    })
  );

  router.get(
    '/recommendations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const recommendations = await getLearnerRecommendations(req.dbUser!);
      res.json({ recommendations });
    })
  );

  router.post(
    '/laboratories/:labId/sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          learningMode: z.string().max(30).optional(),
          difficultyLevel: z.coerce.number().int().min(1).max(5).optional(),
          sessionState: z.record(z.string(), z.unknown()).optional(),
        }),
        req.body ?? {}
      );
      const session = await startLaboratorySession(req.dbUser!, String(req.params.labId), parsed);
      res.status(201).json({ session });
    })
  );

  router.patch(
    '/laboratories/sessions/:sessionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          learningMode: z.string().max(30).optional(),
          difficultyLevel: z.coerce.number().int().min(1).max(5).optional(),
          sessionState: z.record(z.string(), z.unknown()).optional(),
          status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED']).optional(),
        }),
        req.body ?? {}
      );
      const session = await updateLaboratorySession(
        req.dbUser!,
        String(req.params.sessionId),
        parsed
      );
      res.json({ session });
    })
  );

  router.get(
    '/experiments/:id/predictions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const predictions = await listExperimentPredictions(req.dbUser!, String(req.params.id));
      res.json({ predictions });
    })
  );

  router.post(
    '/experiments/:id/predictions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          prediction: z.record(z.string(), z.unknown()),
          explanation: z.string().max(2000).default(''),
        }),
        req.body
      );
      const prediction = await submitExperimentPrediction(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ prediction });
    })
  );

  router.get(
    '/experiments/:id/results',
    requireAuth,
    asyncHandler(async (req, res) => {
      const results = await listExperimentResults(req.dbUser!, String(req.params.id));
      res.json({ results });
    })
  );

  router.post(
    '/experiments/:id/results',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          executionJobId: z.string().max(64).nullable().optional(),
          resultData: z.record(z.string(), z.unknown()),
          metrics: z.record(z.string(), z.unknown()),
          summary: z.string().max(2000).optional(),
        }),
        req.body
      );
      const result = await recordExperimentResult(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ result });
    })
  );

  router.post(
    '/datasets',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          name: z.string().min(1).max(200),
          description: z.string().max(2000).optional(),
          datasetType: z.string().max(50).optional(),
          visibility: z.enum(['PRIVATE', 'SHARED', 'PUBLIC']).optional(),
          fileFormat: z.string().max(50).optional(),
          rowCount: z.coerce.number().int().min(0),
          featureMetadata: z.record(z.string(), z.unknown()).optional(),
          preprocessingMetadata: z.record(z.string(), z.unknown()).optional(),
          content: z.string().max(512000).optional(),
        }),
        req.body
      );
      const created = await createDataset(req.dbUser!, parsed);
      res.status(201).json(created);
    })
  );

  router.get(
    '/datasets/:id/versions',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const versions = await listDatasetVersions(req.dbUser, String(req.params.id));
      res.json({ versions });
    })
  );

  router.post(
    '/datasets/:id/versions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          fileFormat: z.string().max(50).optional(),
          rowCount: z.coerce.number().int().min(0),
          featureMetadata: z.record(z.string(), z.unknown()).optional(),
          preprocessingMetadata: z.record(z.string(), z.unknown()).optional(),
          content: z.string().max(512000).optional(),
        }),
        req.body
      );
      const version = await createDatasetVersion(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ version });
    })
  );

  router.post(
    '/datasets/:id/access',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          userId: z.coerce.number().int().positive(),
          permission: z.enum(['READ', 'USE_IN_EXPERIMENT', 'EDIT', 'MANAGE']),
        }),
        req.body
      );
      const grant = await grantDatasetAccess(
        req.dbUser!,
        String(req.params.id),
        parsed.userId,
        parsed.permission
      );
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'DATASET_ACCESS_GRANT',
        resourceType: 'dataset',
        resourceId: String(req.params.id),
        outcome: 'SUCCESS',
        metadata: { targetUserId: parsed.userId, permission: parsed.permission },
      });
      res.status(201).json({ grant });
    })
  );

  router.delete(
    '/artifacts/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      await deleteArtifact(req.dbUser!, String(req.params.id));
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'ARTIFACT_DELETE',
        resourceType: 'artifact',
        resourceId: String(req.params.id),
        outcome: 'SUCCESS',
      });
      res.json({ ok: true });
    })
  );

  router.get(
    '/models/:id/versions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = await listModelVersionsAndEvaluations(req.dbUser!, String(req.params.id));
      res.json(data);
    })
  );

  router.post(
    '/models/:id/versions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          architectureConfig: z.record(z.string(), z.unknown()),
          parameterCount: z.coerce.number().int().min(0),
          modelArtifactId: z.string().max(64).nullable().optional(),
          trainingExperimentId: z.string().max(64).nullable().optional(),
        }),
        req.body
      );
      const version = await createModelVersion(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ version });
    })
  );

  router.post(
    '/models/:id/evaluations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          modelVersionId: z.string().uuid(),
          datasetVersionId: z.string().uuid(),
          evaluationMetrics: z.record(z.string(), z.unknown()),
          evaluationConfig: z.record(z.string(), z.unknown()).optional(),
          executionJobId: z.string().max(64).nullable().optional(),
        }),
        req.body
      );
      const evaluation = await recordModelEvaluation(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ evaluation });
    })
  );

  router.get(
    '/challenges/:id/attempts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attempts = await listChallengeAttempts(req.dbUser!, String(req.params.id));
      res.json({ attempts });
    })
  );

  router.post(
    '/challenges/:id/attempts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          submittedAnswer: z.record(z.string(), z.unknown()),
          score: z.coerce.number().min(0).max(100),
          passed: z.boolean(),
          hintLevelsViewed: z.array(z.coerce.number().int().min(1).max(5)).optional(),
          feedback: z.record(z.string(), z.unknown()).optional(),
        }),
        req.body
      );
      const attempt = await submitChallengeAttempt(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ attempt });
    })
  );

  router.post(
    '/research/projects/:id/questions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          question: z.string().min(1).max(2000),
          rationale: z.string().max(2000).optional(),
        }),
        req.body
      );
      const question = await addResearchQuestion(req.dbUser!, String(req.params.id), parsed);
      res.status(201).json({ question });
    })
  );

  router.post(
    '/research/projects/:id/experiments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          learnerExperimentId: z.string().min(1).max(64),
          hypothesisId: z.string().max(64).nullable().optional(),
          experimentRole: z.string().max(50).optional(),
        }),
        req.body
      );
      const link = await linkExperimentToResearchProject(
        req.dbUser!,
        String(req.params.id),
        parsed
      );
      res.status(201).json({ link });
    })
  );

  router.get(
    '/notebooks',
    requireAuth,
    asyncHandler(async (req, res) => {
      const notebooks = await listNotebooks(req.dbUser!);
      res.json({ notebooks });
    })
  );

  router.post(
    '/notebooks',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          title: z.string().min(1).max(200),
          description: z.string().max(2000).optional(),
          notebookType: z.string().max(50).optional(),
        }),
        req.body
      );
      const notebook = await createNotebook(req.dbUser!, parsed);
      res.status(201).json({ notebook });
    })
  );

  router.post(
    '/notebooks/:id/entries',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          entryType: z.enum([
            'OBJECTIVE',
            'HYPOTHESIS',
            'CODE',
            'CONFIGURATION',
            'OBSERVATION',
            'RESULT',
            'ERROR',
            'DIAGNOSIS',
            'CONCLUSION',
            'ATTACHMENT',
          ]),
          title: z.string().min(1).max(200),
          content: z.record(z.string(), z.unknown()),
        }),
        req.body
      );
      const entry = await addNotebookEntry(req.dbUser!, String(req.params.id), {
        ...parsed,
        entryType: parsed.entryType as NotebookEntryType,
      });
      res.status(201).json({ entry });
    })
  );

  // 13. Observability & RBAC-Protected Admin/Instructor Metrics
  router.get(
    '/observability/metrics',
    requireAuth,
    requireRole('instructor', 'admin'),
    (_req, res) => {
      res.json({ metrics: observability.getSnapshot() });
    }
  );

  // ============================================================================
  // 14. DOCUMENT 07 API ARCHITECTURE: COURSES, MODULES, LESSONS, GLOSSARY
  // ============================================================================

  router.get(
    '/courses',
    asyncHandler(async (req, res) => {
      const q = parseCollectionQuery(req.query as Record<string, unknown>, {
        allowedSortFields: ['title', 'slug', 'created_at'],
        defaultSort: 'title',
      });
      const courses = listCoursesCatalog();
      const { slice, pagination } = sliceWithCursor(courses, q);
      sendEnvelope(res, req, slice, { pagination });
    })
  );

  router.get(
    '/courses/:courseId',
    asyncHandler(async (req, res) => {
      const course = getCourseDetail(String(req.params.courseId));
      sendEnvelope(res, req, course);
    })
  );

  router.get(
    '/courses/:courseId/modules',
    asyncHandler(async (req, res) => {
      const mods = listCourseModules(String(req.params.courseId));
      sendEnvelope(res, req, mods);
    })
  );

  router.get(
    '/modules/:moduleId',
    asyncHandler(async (req, res) => {
      const mod = getModuleDetail(String(req.params.moduleId));
      sendEnvelope(res, req, mod);
    })
  );

  router.get(
    '/modules/:moduleId/lessons',
    asyncHandler(async (req, res) => {
      const lessonsList = listModuleLessons(String(req.params.moduleId));
      sendEnvelope(res, req, lessonsList);
    })
  );

  router.get(
    '/lessons/:lessonId',
    asyncHandler(async (req, res) => {
      const lesson = getLessonDetail(String(req.params.lessonId));
      sendEnvelope(res, req, lesson);
    })
  );

  router.get(
    '/lessons/:lessonId/concepts',
    asyncHandler(async (req, res) => {
      const items = await getLessonConcepts(String(req.params.lessonId));
      sendEnvelope(res, req, items);
    })
  );

  router.get(
    '/concepts/:conceptId',
    asyncHandler(async (req, res) => {
      const concept = await getConceptDetail(String(req.params.conceptId));
      sendEnvelope(res, req, concept);
    })
  );

  router.get(
    '/glossary',
    asyncHandler(async (req, res) => {
      const q = parseCollectionQuery(req.query as Record<string, unknown>, {
        allowedSortFields: ['term', 'id'],
        defaultSort: 'term',
        defaultLimit: 30,
      });
      const terms = await searchGlossaryTerms(
        typeof req.query.q === 'string' ? req.query.q : undefined
      );
      const { slice, pagination } = sliceWithCursor(terms, q);
      sendEnvelope(res, req, slice, { pagination });
    })
  );

  router.get(
    '/glossary/:termId',
    asyncHandler(async (req, res) => {
      const term = await getGlossaryTermById(String(req.params.termId));
      sendEnvelope(res, req, term);
    })
  );

  router.get(
    '/learning/progress',
    requireAuth,
    asyncHandler(async (req, res) => {
      const progress = await getLearnerProgress(req.dbUser!.id);
      sendEnvelope(res, req, progress);
    })
  );

  router.get(
    '/learning/progress/lessons',
    requireAuth,
    asyncHandler(async (req, res) => {
      const records = await listLessonProgressRecords(req.dbUser!.id);
      sendEnvelope(res, req, records);
    })
  );

  router.put(
    '/learning/progress/lessons/:lessonId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NEEDS_REVIEW']),
        }),
        req.body ?? {}
      );
      const updated = await updateSingleLessonProgress(
        req.dbUser!.id,
        String(req.params.lessonId),
        parsed.status
      );
      sendEnvelope(res, req, updated);
    })
  );

  router.get(
    '/learning/competencies',
    requireAuth,
    asyncHandler(async (req, res) => {
      const competencies = await getLearnerCompetencies(req.dbUser!);
      sendEnvelope(res, req, competencies);
    })
  );

  router.get(
    '/learning/competencies/:competencyId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const evidence = await getConceptCompetencyEvidence(
        req.dbUser!,
        String(req.params.competencyId)
      );
      sendEnvelope(res, req, evidence);
    })
  );

  router.get(
    '/learning/recommendations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const recs = await getLearnerRecommendations(req.dbUser!);
      sendEnvelope(res, req, recs);
    })
  );

  // ============================================================================
  // 15. DOCUMENT 07: LAB SESSIONS & AUTHORITATIVE FORWARD PASS SIMULATION
  // ============================================================================

  router.get(
    '/laboratories/:labId/experiments',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const lab = getLaboratoryDescriptor(req.params.labId as LabId);
      if (!lab) {
        res.status(404).json({ error: 'Laboratory not found.', code: 'NOT_FOUND' });
        return;
      }
      const userExperiments = req.dbUser
        ? (await listExperiments(req.dbUser, { labId: lab.labId, limit: 25 })).items
        : [];
      sendEnvelope(res, req, { laboratory: lab, experiments: userExperiments });
    })
  );

  router.get(
    '/laboratory-sessions/:sessionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = await getLaboratorySession(req.dbUser!, String(req.params.sessionId));
      sendEnvelope(res, req, { session });
    })
  );

  router.patch(
    '/laboratory-sessions/:sessionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          learningMode: z.string().max(30).optional(),
          difficultyLevel: z.coerce.number().int().min(1).max(5).optional(),
          sessionState: z.record(z.string(), z.unknown()).optional(),
          status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED']).optional(),
        }),
        req.body ?? {}
      );
      const session = await updateLaboratorySession(
        req.dbUser!,
        String(req.params.sessionId),
        parsed
      );
      sendEnvelope(res, req, { session });
    })
  );

  router.post(
    '/laboratory-sessions/:sessionId/complete',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = await completeLaboratorySession(req.dbUser!, String(req.params.sessionId));
      sendEnvelope(res, req, { session });
    })
  );

  router.post(
    '/simulations/forward-pass',
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          network: z.object({
            layers: z.array(z.number()),
            activation: z.string(),
            outputActivation: z.string().optional(),
          }),
          inputs: z.array(z.number()),
          weights: z.record(z.string(), z.array(z.array(z.number()))),
          biases: z.record(z.string(), z.array(z.number())).optional(),
        }),
        req.body ?? {}
      );
      const result = computeAuthoritativeForwardPass(parsed);
      sendEnvelope(res, req, result);
    })
  );

  router.post(
    '/simulations/compare-python',
    asyncHandler(async (req, res) => {
      const simLayerSchema = z.object({
        id: z.string().min(1).max(64),
        type: z.enum(['input', 'hidden', 'output']),
        neurons: z.number().int().min(1).max(64),
        activation: z
          .enum([
            'linear',
            'step',
            'sigmoid',
            'tanh',
            'relu',
            'leaky_relu',
            'elu',
            'softmax',
            'gelu',
            'silu',
          ])
          .optional(),
        leakyAlpha: z.number().optional(),
      });
      const initSchema = z.object({
        method: z.enum([
          'zeros',
          'constant',
          'random_uniform',
          'random_normal',
          'xavier',
          'he',
        ]),
        seed: z.number().int(),
        constantValue: z.number().optional(),
        uniformMin: z.number().optional(),
        uniformMax: z.number().optional(),
        normalStd: z.number().optional(),
      });
      const parsed = parseWithSchema(
        z.object({
          config: z.object({
            networkId: z.string().min(1).max(64).optional(),
            schemaVersion: z.string().optional(),
            layers: z.array(simLayerSchema).min(2).max(12),
            initialization: initSchema.optional(),
          }),
          parameters: z.object({
            networkId: z.string().min(1).max(64).optional(),
            schemaVersion: z.string().optional(),
            parameterVersion: z.number().int().optional(),
            initialization: initSchema.optional(),
            layers: z.array(
              z.object({
                layerId: z.string().min(1).max(64),
                layerIndex: z.number().int().min(1).max(12).optional(),
                inNeurons: z.number().int().min(1).max(64),
                outNeurons: z.number().int().min(1).max(64),
                activation: z.enum([
                  'linear',
                  'step',
                  'sigmoid',
                  'tanh',
                  'relu',
                  'leaky_relu',
                  'elu',
                  'softmax',
                  'gelu',
                  'silu',
                ]),
                leakyAlpha: z.number().optional(),
                weights: z.array(z.array(z.number())),
                biases: z.array(z.number()),
              })
            ),
          }),
          inputs: z.union([
            z.array(z.number()).min(1).max(64),
            z.array(z.array(z.number()).min(1).max(64)).min(1).max(128),
          ]),
          atol: z.number().positive().max(1).optional(),
          rtol: z.number().positive().max(1).optional(),
        }),
        req.body ?? {}
      );
      const initCfg = parsed.config.initialization ??
        parsed.parameters.initialization ?? { method: 'xavier' as const, seed: 42 };
      const networkId = parsed.config.networkId ?? parsed.parameters.networkId ?? 'sim-net';
      const report = await compareSimulationWithPythonWorker({
        config: {
          networkId,
          schemaVersion: parsed.config.schemaVersion ?? '1.0',
          layers: parsed.config.layers,
          initialization: initCfg,
        },
        parameters: {
          networkId,
          schemaVersion: parsed.parameters.schemaVersion ?? '1.0',
          parameterVersion: parsed.parameters.parameterVersion ?? 1,
          initialization: parsed.parameters.initialization ?? initCfg,
          layers: parsed.parameters.layers.map((l, idx) => ({
            layerId: l.layerId,
            layerIndex: l.layerIndex ?? idx + 1,
            inNeurons: l.inNeurons,
            outNeurons: l.outNeurons,
            activation: l.activation,
            leakyAlpha: l.leakyAlpha ?? 0.1,
            weights: l.weights,
            biases: l.biases,
          })),
        },
        inputs: parsed.inputs,
        atol: parsed.atol,
        rtol: parsed.rtol,
      });
      sendEnvelope(res, req, report);
    })
  );

  // ============================================================================
  // 16. DOCUMENT 07: ASYNC EXECUTION JOBS (202 ACCEPTED + IDEMPOTENCY + SSE)
  // ============================================================================

  router.post(
    '/execution-jobs',
    optionalAuth,
    executionRateLimiter,
    asyncHandler(async (req, res) => {
      const idempotencyKey = parseIdempotencyKey(
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key']
          : undefined
      );
      const rawBody = (req.body ?? {}) as Record<string, unknown>;
      const parsed = parseWithSchema(ExecutePythonSchema, {
        ...rawBody,
        code: typeof rawBody.code === 'string' ? rawBody.code : '',
      });

      const principalKey = req.dbUser
        ? `user:${req.dbUser.id}`
        : `anon:${req.ip || 'local'}`;

      const { statusCode, body, replayed } = await runWithIdempotency({
        principalKey,
        operation: 'POST:/execution-jobs',
        idempotencyKey,
        payload: parsed,
        execute: async () => {
          const prep = await prepareExecutionSubmission(req, parsed);
          const job = await jobManager.submitAsyncExecutionJob({
            clientJobId: parsed.clientJobId,
            userId: req.dbUser?.id ?? null,
            principalKey: prep.principalKey,
            experimentId: parsed.experimentId ?? null,
            correlationId: req.correlationId ?? 'unknown',
            executionType: parsed.executionType ?? 'python_execution',
            jobType: prep.policy.jobType,
            code: parsed.code,
            files: prep.normalizedFiles,
            entrypoint: prep.normalizedEntrypoint,
            datasetId: parsed.datasetId,
            datasetVersionId: prep.datasetVersionId,
            mountedDataset: prep.mountedDataset,
            sampleCount: parsed.sampleCount,
            noise: parsed.noise,
            seed: prep.effectiveSeed,
            timeoutMs: prep.policy.timeoutMs,
            policy: prep.policy,
            reproducibility: prep.reproducibility,
            onExportedModel: async (rec, exportedModel) => {
              if (!req.dbUser || parsed.saveCheckpointArtifact === false) return null;
              const artifact = await storeArtifact(req.dbUser, {
                experimentId: parsed.experimentId ?? null,
                jobId: rec.jobId,
                kind: 'checkpoint',
                filename: `${rec.jobId}-checkpoint.json`,
                mimeType: 'application/json',
                content: JSON.stringify(exportedModel, null, 2),
              });
              return { id: artifact.id, filename: artifact.filename, sha256: artifact.sha256 };
            },
            onArtifactCollected: async (rec, out) => {
              if (!req.dbUser) return null;
              const artifact = await storeArtifact(req.dbUser, {
                experimentId: parsed.experimentId ?? null,
                jobId: rec.jobId,
                kind: out.kind,
                filename: out.filename,
                mimeType: out.mimeType,
                content: Buffer.from(out.contentBase64, 'base64'),
              });
              return {
                id: artifact.id,
                filename: artifact.filename,
                sha256: artifact.sha256,
                kind: artifact.kind,
                mimeType: artifact.mimeType,
                sizeBytes: artifact.sizeBytes,
              };
            },
          });

          await observability.recordAuditEvent({
            userId: req.dbUser?.id ?? null,
            correlationId: req.correlationId ?? 'unknown',
            action: 'EXECUTION_JOB_SUBMIT',
            resourceType: 'execution_job',
            resourceId: job.jobId,
            outcome: 'SUCCESS',
            metadata: {
              runtimeProfileId: job.runtimeProfileId,
              jobType: job.jobType,
              datasetVersionId: job.datasetVersionId,
            },
          });

          return {
            statusCode: 202,
            body: {
              job,
              runtimeProfileId: job.runtimeProfileId,
              reproducibility: job.reproducibility,
              executionMetrics: job.executionMetrics,
              links: {
                self: `/api/v1/execution-jobs/${job.jobId}`,
                events: `/api/v1/execution-jobs/${job.jobId}/events`,
                logs: `/api/v1/execution-jobs/${job.jobId}/logs`,
                results: `/api/v1/execution-jobs/${job.jobId}/results`,
                artifacts: `/api/v1/execution-jobs/${job.jobId}/artifacts`,
              },
            },
          };
        },
      });

      res.setHeader('X-Idempotency-Replayed', replayed ? 'true' : 'false');
      sendEnvelope(res, req, body, { statusCode });
    })
  );

  router.get(
    '/execution-jobs',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const q = parseCollectionQuery(req.query as Record<string, unknown>, {
        allowedSortFields: ['submitted_at', 'state', 'duration_ms'],
        defaultSort: '-submitted_at',
        defaultLimit: 20,
        maxLimit: 100,
      });
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status.trim()
          ? req.query.status.trim().toUpperCase()
          : null;

      const list = await jobManager.listJobs(req.dbUser?.id ?? null, req.dbUser?.role, 100);
      let items = [...list.jobs];
      if (statusFilter) {
        items = items.filter((j) => j.state === statusFilter);
      }
      items.sort((a, b) => {
        let cmp = 0;
        if (q.sortField === 'submitted_at') {
          cmp = a.submittedAt.localeCompare(b.submittedAt);
        } else if (q.sortField === 'state') {
          cmp = a.state.localeCompare(b.state);
        } else if (q.sortField === 'duration_ms') {
          cmp = (a.durationMs ?? 0) - (b.durationMs ?? 0);
        }
        return q.sortDir === 'desc' ? -cmp : cmp;
      });
      const { slice, pagination } = sliceWithCursor(items, q);
      sendEnvelope(res, req, slice, { pagination });
    })
  );

  router.get(
    '/execution-jobs/:jobId',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const job = await jobManager.getJob(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      sendEnvelope(res, req, job);
    })
  );

  router.post(
    '/execution-jobs/:jobId/cancel',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const job = jobManager.cancelJob(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      sendEnvelope(res, req, { job });
    })
  );

  router.get(
    '/execution-jobs/:jobId/events',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId);
      const snapshot = await jobManager.getJobEvents(
        jobId,
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );

      if (req.query.format === 'json') {
        sendEnvelope(res, req, snapshot);
        return;
      }

      const lastEventIdRaw =
        typeof req.headers['last-event-id'] === 'string'
          ? req.headers['last-event-id']
          : typeof req.query.lastEventId === 'string'
            ? req.query.lastEventId
            : '0';
      const lastEventId = Number.isFinite(Number(lastEventIdRaw)) ? Number(lastEventIdRaw) : 0;

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let closed = false;
      const terminalStates = new Set(['COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'REJECTED']);
      let unsubscribe: () => void = () => {};

      const streamGuard = setTimeout(() => {
        if (!closed && !res.writableEnded) {
          closed = true;
          unsubscribe();
          res.end();
        }
      }, 15_000);

      const writeEvent = (evt: {
        id: number;
        event: string;
        jobId: string;
        state: string;
        data: Record<string, unknown>;
        timestamp: string;
      }) => {
        if (closed || res.writableEnded) return;
        res.write(`id: ${evt.id}\n`);
        res.write(`event: ${evt.event}\n`);
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
        if (terminalStates.has(evt.state)) {
          closed = true;
          clearTimeout(streamGuard);
          unsubscribe();
          res.end();
        }
      };

      unsubscribe = jobManager.subscribeJobEvents(jobId, lastEventId, writeEvent);
      if (closed) {
        unsubscribe();
      }

      req.on('close', () => {
        closed = true;
        clearTimeout(streamGuard);
        unsubscribe();
      });

      if (!jobManager.hasStreamHistory(jobId) && terminalStates.has(snapshot.state) && !closed && !res.writableEnded) {
        for (const evt of snapshot.events) {
          if (evt.id > lastEventId && !closed && !res.writableEnded) {
            writeEvent({
              id: evt.id,
              event:
                evt.state === 'COMPLETED'
                  ? 'job_completed'
                  : evt.state === 'FAILED'
                    ? 'job_failed'
                    : evt.state === 'CANCELLED'
                      ? 'job_cancelled'
                      : evt.state === 'TIMED_OUT'
                        ? 'job_timed_out'
                        : evt.event,
              jobId: evt.jobId,
              state: evt.state,
              data: evt.data,
              timestamp: evt.timestamp,
            });
          }
        }
        if (!closed && !res.writableEnded) {
          closed = true;
          clearTimeout(streamGuard);
          unsubscribe();
          res.end();
        }
      }
    })
  );

  router.get(
    '/execution-jobs/:jobId/logs',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const logs = await jobManager.getJobLogs(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      sendEnvelope(res, req, logs);
    })
  );

  router.get(
    '/execution-jobs/:jobId/artifacts',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const items = await jobManager.getJobArtifacts(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      sendEnvelope(res, req, items);
    })
  );

  router.get(
    '/execution-jobs/:jobId/results',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const result = await jobManager.getJobResult(
        String(req.params.jobId),
        req.dbUser?.id ?? null,
        req.dbUser?.role
      );
      sendEnvelope(res, req, result);
    })
  );

  // ============================================================================
  // 17. DOCUMENT 07: TWO-STEP ARTIFACT UPLOAD WORKFLOW & METADATA
  // ============================================================================

  router.post(
    '/artifacts/upload-requests',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          filename: z.string().min(1).max(160),
          mimeType: z.string().min(1).max(120),
          sizeBytes: z.coerce.number().int(),
          kind: z.enum([
            'checkpoint',
            'pytorch_export',
            'metrics_curve',
            'report',
            'dataset_snapshot',
          ]),
          experimentId: z.string().max(64).nullable().optional(),
          jobId: z.string().max(64).nullable().optional(),
        }),
        req.body ?? {}
      );
      const issued = await requestArtifactUpload(req.dbUser!, parsed);
      sendEnvelope(res, req, issued, { statusCode: 201 });
    })
  );

  router.put(
    '/artifacts/upload-staging/:uploadToken',
    optionalAuth,
    express.raw({ type: '*/*', limit: '5mb' }),
    asyncHandler(async (req, res) => {
      let rawBuffer: Buffer;
      if (Buffer.isBuffer(req.body)) {
        rawBuffer = req.body;
      } else if (typeof req.body === 'string') {
        rawBuffer = Buffer.from(req.body, 'utf8');
      } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        rawBuffer = Buffer.from(JSON.stringify(req.body), 'utf8');
      } else {
        rawBuffer = Buffer.alloc(0);
      }

      const staged = await stageArtifactUpload(
        req.dbUser,
        String(req.params.uploadToken),
        rawBuffer
      );
      sendEnvelope(res, req, staged);
    })
  );

  router.post(
    '/artifacts/:id/complete-upload',
    requireAuth,
    asyncHandler(async (req, res) => {
      const artifact = await completeArtifactUpload(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { artifact });
    })
  );

  router.get(
    '/artifacts/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const artifact = await getArtifactMetadata(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { artifact });
    })
  );

  // ============================================================================
  // 18. DOCUMENT 07: DATASETS, MODELS, CHALLENGES, RESEARCH, NOTEBOOKS
  // ============================================================================

  router.get(
    '/datasets/:id',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const dataset = await getDatasetById(req.dbUser, String(req.params.id));
      sendEnvelope(res, req, { dataset });
    })
  );

  router.patch(
    '/datasets/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          name: z.string().min(1).max(200).optional(),
          description: z.string().max(2000).optional(),
          visibility: z.enum(['PRIVATE', 'SHARED', 'PUBLIC']).optional(),
        }),
        req.body ?? {}
      );
      const dataset = await updateDatasetMetadata(req.dbUser!, String(req.params.id), parsed);
      sendEnvelope(res, req, { dataset });
    })
  );

  router.get(
    '/dataset-versions/:versionId',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const version = await getDatasetVersionById(req.dbUser, String(req.params.versionId));
      sendEnvelope(res, req, { version });
    })
  );

  router.post(
    '/dataset-versions/:versionId/validate',
    requireAuth,
    asyncHandler(async (req, res) => {
      const report = await validateDatasetVersion(req.dbUser!, String(req.params.versionId));
      sendEnvelope(res, req, report);
    })
  );

  router.get(
    '/dataset-versions/:versionId/statistics',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const stats = await getDatasetVersionStatistics(req.dbUser, String(req.params.versionId));
      sendEnvelope(res, req, stats);
    })
  );

  router.get(
    '/models/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const model = await getModelById(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { model });
    })
  );

  router.get(
    '/model-versions/:versionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const version = await getModelVersionById(req.dbUser!, String(req.params.versionId));
      sendEnvelope(res, req, { version });
    })
  );

  router.post(
    '/model-versions/:versionId/evaluations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const version = await getModelVersionById(req.dbUser!, String(req.params.versionId));
      const parsed = parseWithSchema(
        z.object({
          datasetVersionId: z.string().uuid(),
          evaluationMetrics: z.record(z.string(), z.unknown()),
          evaluationConfig: z.record(z.string(), z.unknown()).optional(),
          executionJobId: z.string().max(64).nullable().optional(),
        }),
        req.body ?? {}
      );
      const evaluation = await recordModelEvaluation(req.dbUser!, version.modelId, {
        ...parsed,
        modelVersionId: version.id,
      });
      sendEnvelope(res, req, { evaluation }, { statusCode: 201 });
    })
  );

  router.get(
    '/model-evaluations/:evaluationId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const evaluation = await getModelEvaluationById(
        req.dbUser!,
        String(req.params.evaluationId)
      );
      sendEnvelope(res, req, { evaluation });
    })
  );

  router.get(
    '/challenges',
    asyncHandler(async (req, res) => {
      const items = await listChallengesCatalog();
      sendEnvelope(res, req, items);
    })
  );

  router.get(
    '/challenges/:id',
    asyncHandler(async (req, res) => {
      const challenge = await getChallengeDetail(String(req.params.id));
      sendEnvelope(res, req, challenge);
    })
  );

  router.get(
    '/challenges/:id/hints',
    asyncHandler(async (req, res) => {
      const items = await listChallengeHints(String(req.params.id));
      sendEnvelope(res, req, items);
    })
  );

  router.get(
    '/challenge-attempts/:attemptId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attempt = await getChallengeAttemptById(req.dbUser!, String(req.params.attemptId));
      sendEnvelope(res, req, { attempt });
    })
  );

  router.post(
    '/challenge-attempts/:attemptId/hints',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({ hintLevel: z.coerce.number().int().min(1).max(5).default(1) }),
        req.body ?? {}
      );
      const hint = await requestAttemptHint(
        req.dbUser!,
        String(req.params.attemptId),
        parsed.hintLevel
      );
      sendEnvelope(res, req, hint);
    })
  );

  router.get(
    '/challenge-attempts/:attemptId/evaluation',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attempt = await getChallengeAttemptById(req.dbUser!, String(req.params.attemptId));
      sendEnvelope(res, req, {
        attemptId: attempt.id,
        score: attempt.score,
        passed: attempt.passed,
        independentPerformance: attempt.independentPerformance,
        hintsViewedCount: attempt.hintsViewedCount,
        feedback: attempt.feedback,
      });
    })
  );

  router.get(
    '/research/projects/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const project = await getResearchProjectById(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { project });
    })
  );

  router.patch(
    '/research/projects/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          title: z.string().min(1).max(250).optional(),
          researchQuestion: z.string().min(1).max(2000).optional(),
          baselineSummary: z.string().max(2000).optional(),
          status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']).optional(),
        }),
        req.body ?? {}
      );
      const project = await updateResearchProject(req.dbUser!, String(req.params.id), parsed);
      sendEnvelope(res, req, { project });
    })
  );

  router.get(
    '/research/projects/:id/questions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const questions = await listResearchQuestions(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, questions);
    })
  );

  router.get(
    '/research/projects/:id/hypotheses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await listResearchHypotheses(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, items);
    })
  );

  router.get(
    '/research/projects/:id/experiments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const links = await listResearchExperiments(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, links);
    })
  );

  router.get(
    '/research/experiments/:experimentId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const link = await getResearchExperimentLinkById(
        req.dbUser!,
        String(req.params.experimentId)
      );
      sendEnvelope(res, req, { link });
    })
  );

  router.get(
    '/notebooks/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const notebook = await getNotebookById(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, { notebook });
    })
  );

  router.patch(
    '/notebooks/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          title: z.string().min(1).max(200).optional(),
          description: z.string().max(2000).optional(),
        }),
        req.body ?? {}
      );
      const notebook = await updateNotebook(req.dbUser!, String(req.params.id), parsed);
      sendEnvelope(res, req, { notebook });
    })
  );

  router.get(
    '/notebooks/:id/entries',
    requireAuth,
    asyncHandler(async (req, res) => {
      const entries = await listNotebookEntries(req.dbUser!, String(req.params.id));
      sendEnvelope(res, req, entries);
    })
  );

  router.patch(
    '/notebook-entries/:entryId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          title: z.string().min(1).max(200).optional(),
          content: z.record(z.string(), z.unknown()).optional(),
        }),
        req.body ?? {}
      );
      const entry = await updateNotebookEntry(req.dbUser!, String(req.params.entryId), parsed);
      sendEnvelope(res, req, { entry });
    })
  );

  router.delete(
    '/notebook-entries/:entryId',
    requireAuth,
    asyncHandler(async (req, res) => {
      await deleteNotebookEntry(req.dbUser!, String(req.params.entryId));
      sendEnvelope(res, req, { deleted: true });
    })
  );

  // ============================================================================
  // 19. DOCUMENT 07: STRICT RBAC ADMIN & GOVERNANCE ROUTES
  // ============================================================================

  router.get(
    '/admin/users',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const users = await adminListUsers(Number(req.query.limit ?? 50));
      sendEnvelope(res, req, users);
    })
  );

  router.patch(
    '/admin/users/:userId/status',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          status: z.enum(['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DISABLED']),
        }),
        req.body ?? {}
      );
      const targetUserId = Number(req.params.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        throw new ValidationError('Invalid target userId.');
      }
      const updated = await adminUpdateUserStatus(targetUserId, parsed.status);
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'ADMIN_USER_STATUS_CHANGE',
        resourceType: 'user',
        resourceId: String(targetUserId),
        outcome: 'SUCCESS',
        metadata: { newStatus: parsed.status },
      });
      sendEnvelope(res, req, { user: updated });
    })
  );

  router.get(
    '/admin/execution-jobs',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const jobs = await adminListExecutionJobs(jobManager, Number(req.query.limit ?? 50));
      sendEnvelope(res, req, jobs);
    })
  );

  router.get(
    '/admin/system/health',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const health = await adminGetSystemHealth(req.dbUser!);
      sendEnvelope(res, req, { ...health, workerStatus: jobManager.getWorkerStatus() });
    })
  );

  router.get(
    '/admin/audit-events',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const events = await adminListAuditEvents(Number(req.query.limit ?? 50));
      sendEnvelope(res, req, events);
    })
  );

  router.get(
    '/admin/worker-status',
    requireAuth,
    requireRole('instructor', 'admin'),
    (req: AuthRequest, res) => {
      sendEnvelope(res, req, jobManager.getWorkerStatus());
    }
  );

  // ============================================================================
  // 20. DOCUMENT 14: EXPERIMENT TRACKING & REPRODUCIBILITY ROUTES
  // ============================================================================

  router.post(
    '/experiments/:experimentId/tags',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          tags: z.array(z.string().min(1).max(64)).max(25),
          runId: z.string().uuid().nullable().optional(),
        }),
        req.body ?? {}
      );
      const result = await setExperimentTags(
        req.dbUser!,
        String(req.params.experimentId),
        parsed.tags,
        parsed.runId ?? null
      );
      sendEnvelope(res, req, result, { statusCode: 201 });
    })
  );

  router.post(
    '/experiments/:experimentId/runs',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          configuration: z.record(z.string(), z.unknown()).optional(),
          runType: z.enum(['STANDARD', 'RETRY', 'REPRODUCTION', 'BASELINE']).optional(),
          status: z
            .enum([
              'CREATED',
              'QUEUED',
              'SCHEDULED',
              'STARTING',
              'RUNNING',
              'COMPLETED',
              'FAILED',
              'CANCELLED',
              'TIMED_OUT',
              'RESOURCE_EXHAUSTED',
            ])
            .optional(),
          isBaseline: z.boolean().optional(),
          isPartial: z.boolean().optional(),
          executionJobId: z.string().max(64).nullable().optional(),
          datasetVersionId: z.string().uuid().nullable().optional(),
          modelVersionId: z.string().uuid().nullable().optional(),
          baselineRunId: z.string().uuid().nullable().optional(),
          retryOfRunId: z.string().uuid().nullable().optional(),
          retryReason: z.string().max(500).nullable().optional(),
          reproducedFromRunId: z.string().uuid().nullable().optional(),
          executionEnvironmentLabel: z.string().max(120).optional(),
          environmentManifest: z.record(z.string(), z.unknown()).optional(),
          randomSeeds: z.record(z.string(), z.unknown()).optional(),
          finalMetrics: z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional(),
          errorCategory: z.string().max(80).nullable().optional(),
          errorSummary: z.string().max(1000).nullable().optional(),
          failureTraceback: z.string().max(4000).nullable().optional(),
          durationMs: z.coerce.number().int().min(0).nullable().optional(),
          startedAt: z.string().nullable().optional(),
          endedAt: z.string().nullable().optional(),
        }),
        req.body ?? {}
      );
      const detail = await createExperimentRun(req.dbUser!, String(req.params.experimentId), {
        ...parsed,
        configuration: parsed.configuration as ExperimentConfigurationInput | undefined,
        runType: parsed.runType as ExperimentRunType | undefined,
        status: parsed.status as ExperimentRunStatus | undefined,
      });
      sendEnvelope(res, req, detail, { statusCode: 201 });
    })
  );

  router.get(
    '/experiments/:experimentId/runs',
    requireAuth,
    asyncHandler(async (req, res) => {
      const runs = await listExperimentRuns(req.dbUser!, String(req.params.experimentId));
      sendEnvelope(res, req, { runs });
    })
  );

  router.get(
    '/runs/:runId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const detail = await getExperimentRunDetail(req.dbUser!, String(req.params.runId));
      sendEnvelope(res, req, detail);
    })
  );

  router.post(
    '/runs/:runId/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          preservePartial: z.boolean().optional(),
          reason: z.string().max(500).optional(),
        }),
        req.body ?? {}
      );
      const detail = await cancelExperimentRun(req.dbUser!, String(req.params.runId), {
        ...parsed,
        jobManager,
      });
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'EXPERIMENT_RUN_CANCEL',
        resourceType: 'experiment_run',
        resourceId: String(req.params.runId),
        outcome: 'SUCCESS',
        metadata: { isPartial: detail.run.isPartial },
      });
      sendEnvelope(res, req, detail);
    })
  );

  router.post(
    '/runs/:runId/retry',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          retryReason: z.string().max(500).optional(),
          configurationOverrides: z.record(z.string(), z.unknown()).optional(),
          status: z
            .enum([
              'CREATED',
              'QUEUED',
              'SCHEDULED',
              'STARTING',
              'RUNNING',
              'COMPLETED',
              'FAILED',
              'CANCELLED',
              'TIMED_OUT',
              'RESOURCE_EXHAUSTED',
            ])
            .optional(),
          finalMetrics: z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional(),
        }),
        req.body ?? {}
      );
      const detail = await retryExperimentRun(req.dbUser!, String(req.params.runId), {
        retryReason: parsed.retryReason,
        configurationOverrides: parsed.configurationOverrides as
          | ExperimentConfigurationInput
          | undefined,
        status: parsed.status as ExperimentRunStatus | undefined,
        finalMetrics: parsed.finalMetrics,
      });
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'EXPERIMENT_RUN_RETRY',
        resourceType: 'experiment_run',
        resourceId: detail.run.id,
        outcome: 'SUCCESS',
        metadata: { retryOfRunId: String(req.params.runId) },
      });
      sendEnvelope(res, req, detail, { statusCode: 201 });
    })
  );

  router.post(
    '/runs/:runId/metrics',
    requireAuth,
    asyncHandler(async (req, res) => {
      const MetricEventSchema = z.object({
        idempotencyKey: z.string().max(128).optional(),
        metricName: z.string().min(1).max(100),
        metricDefinition: z.string().max(500).optional(),
        split: z.enum(['train', 'validation', 'test', 'eval']).optional(),
        step: z.coerce.number().int().min(0).default(0),
        epoch: z.coerce.number().int().min(0).nullable().optional(),
        value: z.unknown(),
        structuredValue: z.record(z.string(), z.unknown()).nullable().optional(),
      });
      const parsed = parseWithSchema(
        z.object({
          events: z.array(MetricEventSchema).min(1).max(200),
        }),
        req.body ?? {}
      );
      const result = await recordRunMetricsBatch(
        req.dbUser!,
        String(req.params.runId),
        parsed.events
      );
      sendEnvelope(res, req, result, { statusCode: 201 });
    })
  );

  router.get(
    '/runs/:runId/metrics',
    requireAuth,
    asyncHandler(async (req, res) => {
      const metrics = await listRunMetrics(req.dbUser!, String(req.params.runId));
      sendEnvelope(res, req, { metrics });
    })
  );

  router.get(
    '/runs/:runId/metrics/:metricName',
    requireAuth,
    asyncHandler(async (req, res) => {
      const metrics = await listRunMetrics(
        req.dbUser!,
        String(req.params.runId),
        String(req.params.metricName)
      );
      sendEnvelope(res, req, { metrics });
    })
  );

  router.get(
    '/runs/:runId/artifacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const artifacts = await listRunArtifacts(req.dbUser!, String(req.params.runId));
      sendEnvelope(res, req, { artifacts });
    })
  );

  router.post(
    '/runs/:runId/artifacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          artifactId: z.string().max(64).optional(),
          artifactType: z.string().min(1).max(60),
          filename: z.string().max(120).optional(),
          mimeType: z.string().max(80).optional(),
          content: z.string().max(512000).optional(),
          accessPolicy: z.enum(['PRIVATE', 'PROJECT', 'PUBLIC']).optional(),
          retentionPolicy: z.string().max(40).optional(),
          isPartial: z.boolean().optional(),
        }),
        req.body ?? {}
      );
      const artifact = await attachRunArtifact(req.dbUser!, String(req.params.runId), parsed);
      sendEnvelope(res, req, { artifact }, { statusCode: 201 });
    })
  );

  router.post(
    '/artifacts/:id/verify',
    requireAuth,
    asyncHandler(async (req, res) => {
      const report = await verifyRunArtifactIntegrity(req.dbUser!, String(req.params.id));
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'ARTIFACT_INTEGRITY_VERIFY',
        resourceType: 'artifact',
        resourceId: String(req.params.id),
        outcome: report.valid ? 'SUCCESS' : 'ERROR',
        metadata: { integrityStatus: report.integrityStatus },
      });
      sendEnvelope(res, req, report);
    })
  );

  router.post(
    '/experiment-comparisons',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          name: z.string().min(1).max(200),
          runIds: z.array(z.string().uuid()).min(2).max(20),
          baselineRunId: z.string().uuid().nullable().optional(),
        }),
        req.body ?? {}
      );
      const comparison = await createExperimentComparison(req.dbUser!, parsed);
      sendEnvelope(res, req, { comparison }, { statusCode: 201 });
    })
  );

  router.get(
    '/experiment-comparisons/:comparisonId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const comparison = await getExperimentComparison(
        req.dbUser!,
        String(req.params.comparisonId)
      );
      sendEnvelope(res, req, { comparison });
    })
  );

  router.get(
    '/runs/:runId/reproducibility',
    requireAuth,
    asyncHandler(async (req, res) => {
      const repro = await getRunReproducibility(req.dbUser!, String(req.params.runId));
      sendEnvelope(res, req, repro);
    })
  );

  router.post(
    '/runs/:runId/reproducibility/revise',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          correctionReason: z.string().min(1).max(1000),
          environmentManifest: z.record(z.string(), z.unknown()).optional(),
          randomSeeds: z.record(z.string(), z.unknown()).optional(),
        }),
        req.body ?? {}
      );
      const revised = await reviseRunManifest(req.dbUser!, String(req.params.runId), parsed);
      sendEnvelope(res, req, revised, { statusCode: 201 });
    })
  );

  router.post(
    '/runs/:runId/reproduction-attempts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = parseWithSchema(
        z.object({
          reproducedMetrics: z.record(z.string(), z.number().nullable()).optional(),
          atol: z.coerce.number().positive().optional(),
          rtol: z.coerce.number().positive().optional(),
          environmentOverride: z.record(z.string(), z.unknown()).optional(),
          deterministicModeEnabled: z.boolean().optional(),
          unsupportedDeterministicOps: z.array(z.string()).optional(),
          executionJobId: z.string().max(64).nullable().optional(),
          notes: z.string().max(1000).optional(),
        }),
        req.body ?? {}
      );
      const result = await createReproductionAttempt(
        req.dbUser!,
        String(req.params.runId),
        parsed
      );
      await observability.recordAuditEvent({
        userId: req.dbUser!.id,
        correlationId: req.correlationId ?? 'unknown',
        action: 'EXPERIMENT_RUN_REPRODUCE',
        resourceType: 'experiment_run',
        resourceId: result.attemptRun.run.id,
        outcome: result.toleranceReport.withinNumericalTolerance ? 'SUCCESS' : 'ERROR',
        metadata: {
          sourceRunId: String(req.params.runId),
          updatedLevel: result.updatedSourceAssessment.level,
        },
      });
      sendEnvelope(res, req, result, { statusCode: 201 });
    })
  );

  router.get(
    '/reproduction-attempts/:attemptId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await getReproductionAttempt(req.dbUser!, String(req.params.attemptId));
      sendEnvelope(res, req, result);
    })
  );

  // ============================================================================
  // 21. DOCUMENT 15: TESTING, QUALITY ASSURANCE & RELEASE READINESS ROUTES
  // ============================================================================

  router.get(
    '/quality/strategy',
    asyncHandler(async (req, res) => {
      const strategy = await getQualityOverview();
      sendEnvelope(res, req, { strategy });
    })
  );

  router.get(
    '/quality/readiness',
    requireAuth,
    asyncHandler(async (req, res) => {
      const readiness = await evaluateLiveReleaseReadiness();
      sendEnvelope(res, req, { readiness });
    })
  );

  router.post(
    '/quality/verify',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const verification = await triggerAuditedQualityVerification(
        req.dbUser!,
        req.correlationId ?? 'unknown'
      );
      sendEnvelope(res, req, verification);
    })
  );

  // ============================================================================
  // 22. DOCUMENT 16: DEPLOYMENT, DEVOPS, MONITORING & RELIABILITY ROUTES
  // ============================================================================

  router.get(
    '/operations/architecture',
    asyncHandler(async (req, res) => {
      sendEnvelope(res, req, { architecture: DEPLOYMENT_ARCHITECTURE_OVERVIEW });
    })
  );

  router.get(
    '/operations/telemetry',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const telemetry = await getLiveOperationsTelemetry(jobManager);
      sendEnvelope(res, req, { telemetry });
    })
  );

  router.post(
    '/operations/smoke-check',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const smokeReport = await runLiveSmokeVerification(
        req.dbUser!,
        req.correlationId ?? 'unknown',
        jobManager
      );
      sendEnvelope(res, req, { smokeReport });
    })
  );

  // ============================================================================
  // 23. DOCUMENT 17: IMPLEMENTATION BACKLOG, MILESTONES & CORE LOOP VERIFICATION
  // ============================================================================

  router.get(
    '/delivery/plan',
    asyncHandler(async (req, res) => {
      sendEnvelope(res, req, { plan: getDeliveryPlanOverview() });
    })
  );

  router.get(
    '/delivery/readiness',
    requireAuth,
    asyncHandler(async (req, res) => {
      const readiness = await evaluateLiveDeliveryReadiness(jobManager);
      sendEnvelope(res, req, { readiness });
    })
  );

  router.post(
    '/delivery/verify-loop',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const loopReport = await runCoreMvpLoopVerification(
        req.dbUser!,
        req.correlationId ?? 'unknown',
        jobManager
      );
      sendEnvelope(res, req, { loopReport });
    })
  );

  // ============================================================================
  // 24. DOCUMENT 18: REPOSITORY STRUCTURE, CODING STANDARDS & BOUNDARY AUDITS
  // ============================================================================

  router.get(
    '/standards/overview',
    asyncHandler(async (req, res) => {
      sendEnvelope(res, req, { overview: getDocument18StandardsOverview() });
    })
  );

  router.post(
    '/standards/audit',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const report = await runLiveRepositoryStandardsAudit(
        req.dbUser!,
        req.correlationId ?? 'unknown'
      );
      sendEnvelope(res, req, { report });
    })
  );

  // ============================================================================
  // 25. DOCUMENT 19: DEVELOPMENT ENVIRONMENT, LOCAL INFRA & FIRST DEPLOYMENT RUNBOOK
  // ============================================================================

  router.get(
    '/environment/runbook',
    asyncHandler(async (req, res) => {
      sendEnvelope(res, req, { runbook: getDocument19RunbookOverview() });
    })
  );

  router.get(
    '/environment/status',
    requireAuth,
    asyncHandler(async (req, res) => {
      const status = await evaluateLiveEnvironmentRunbook(jobManager);
      sendEnvelope(res, req, { status });
    })
  );

  router.post(
    '/environment/verify',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const preflight = await runLiveEnvironmentPreflightVerification(
        req.dbUser!,
        req.correlationId ?? 'unknown',
        jobManager
      );
      sendEnvelope(res, req, { preflight });
    })
  );

  // ============================================================================
  // 26. DOCUMENT 20: RELEASE MANAGEMENT, PRODUCT GOVERNANCE & EVOLUTION STRATEGY
  // ============================================================================

  const featureEvaluationSchema = z.object({
    title: z.string().trim().min(3).max(160),
    category: z.enum(['Product', 'Architecture', 'Security', 'Research', 'Operations']),
    priority: z.enum(['P0', 'P1', 'P2', 'P3']),
    hasObservableUserProblem: z.boolean(),
    hasSupportingEvidence: z.boolean(),
    duplicatesExistingCapability: z.boolean(),
    complexityProportional: z.boolean(),
    securityControllable: z.boolean(),
    mathematicallyOrEmpiricallyVerifiable: z.boolean(),
    supportsCoreLifecycle: z.boolean(),
    rollbackPlanDefined: z.boolean(),
    estimatedMaintenanceCost: z.enum(['low', 'medium', 'high']),
  });

  const releaseVerifySchema = z.object({
    targetChannel: z.enum(['Development', 'Alpha', 'Beta', 'Stable']).optional(),
  });

  router.get(
    '/governance/overview',
    asyncHandler(async (req, res) => {
      sendEnvelope(res, req, { overview: getDocument20GovernanceOverview() });
    })
  );

  router.get(
    '/governance/status',
    requireAuth,
    asyncHandler(async (req, res) => {
      const status = await evaluateLiveProductGovernance(jobManager);
      sendEnvelope(res, req, { status });
    })
  );

  router.post(
    '/governance/evaluate-feature',
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = parseWithSchema(featureEvaluationSchema, req.body);
      const evaluation = evaluateFeatureProposalRequest(input);
      sendEnvelope(res, req, { evaluation });
    })
  );

  router.post(
    '/governance/release-verify',
    requireAuth,
    requireRole('instructor', 'admin'),
    asyncHandler(async (req, res) => {
      const body = parseWithSchema(releaseVerifySchema, req.body ?? {});
      const verification = await runAuditedReleaseGovernanceGate(
        req.dbUser!,
        req.correlationId ?? 'unknown',
        jobManager,
        body.targetChannel
      );
      sendEnvelope(res, req, { verification });
    })
  );

  return { router, jobManager };
}
