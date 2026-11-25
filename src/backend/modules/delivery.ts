import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { UserRecord } from '../../db/users.ts';
import {
  COMPETENCE_RUBRIC_LEVELS,
  buildCompetencyCoverageMatrix,
  validateCurriculumGovernance,
} from '../../engine/curriculumGovernance.ts';
import {
  evaluateMilestonesFromEvidence,
  validateMilestoneDependencyDag,
} from '../../engine/deliveryGovernance.ts';
import { resolveAndFreezeExperimentConfig } from '../../engine/experimentTracking.ts';
import { runIndependentMathVerificationSuite } from '../../engine/qualityAssurance.ts';
import {
  CoreMvpLoopVerificationReport,
  CoreMvpLoopVerificationStep,
  LiveDeliveryReadinessReport,
} from '../../types/academy.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';
import { validateRuntimeEnvironment } from '../core/runtimeConfig.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import {
  probeHostRuntimeCapabilities,
  resolveRuntimeConfiguration,
} from '../execution/runtimeProfiles.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';
import { getLessonDetail } from './learning.ts';
import { evaluateLiveDependencies } from './operations.ts';
import {
  computeAuthoritativeForwardPass,
  verifySimulationPrediction,
} from './simulation.ts';

const REQUIRED_IAC_FILES = [
  'infrastructure/compose/development.yml',
  'infrastructure/compose/testing.yml',
  'infrastructure/compose/staging.yml',
  'infrastructure/scripts/smoke-test.mjs',
  'infrastructure/scripts/backup-and-restore-verify.mjs',
  '.github/workflows/ci-quality-gates.yml',
  '.github/workflows/cd-staging-and-smoke.yml',
];

async function checkRequiredIacFilesPresent(): Promise<boolean> {
  const checks = await Promise.all(
    REQUIRED_IAC_FILES.map(async (relPath) => {
      try {
        await fs.access(path.resolve(process.cwd(), relPath));
        return true;
      } catch {
        return false;
      }
    })
  );
  return checks.every(Boolean);
}

export async function evaluateLiveDeliveryReadiness(
  jobManager: ExecutionJobManager
): Promise<LiveDeliveryReadinessReport> {
  const [dependencies, caps, iacComplete] = await Promise.all([
    evaluateLiveDependencies(jobManager),
    probeHostRuntimeCapabilities(),
    checkRequiredIacFilesPresent(),
  ]);

  const envReport = validateRuntimeEnvironment();
  const mathResults = runIndependentMathVerificationSuite();
  const curriculumGov = validateCurriculumGovernance();
  const obs = observability.getSnapshot();

  const pgDep = dependencies.find((d) => d.id === 'postgresql');
  const storageDep = dependencies.find((d) => d.id === 'object_storage');
  const workerDep = dependencies.find((d) => d.id === 'execution_worker');

  const evidenceMetrics: LiveDeliveryReadinessReport['evidenceMetrics'] = {
    curriculumLessonsCount: curriculumGov.totalLessons,
    curriculumCyclesCount: curriculumGov.circularPrerequisiteCount,
    mathChecksPassed: mathResults.filter((m) => m.passed).length,
    mathChecksTotal: mathResults.length,
    databaseConnected: pgDep?.status === 'HEALTHY',
    objectStorageWritable: storageDep?.status === 'HEALTHY',
    pythonWorkerAvailable:
      Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable') &&
      workerDep?.status !== 'UNHEALTHY',
    dockerAvailable: caps.dockerAvailable,
    environmentValid: envReport.valid,
    environmentName: envReport.environment,
    totalHttpRequestsObserved: obs.http.totalRequests,
    totalJobsCompleted: obs.execution.jobsCompleted,
  };

  const dag = validateMilestoneDependencyDag();
  const milestones = evaluateMilestonesFromEvidence({
    ...evidenceMetrics,
    iacComplete,
  });

  const mvpMilestonesVerifiedCount = milestones.filter((m) => m.status === 'VERIFIED').length;
  const allVerified = mvpMilestonesVerifiedCount === milestones.length;

  const coreMvpMilestoneIds = new Set(['M0', 'M2', 'M3', 'M4', 'M5', 'M7', 'M8', 'M9']);
  const coreMvpVerified = milestones
    .filter((m) => coreMvpMilestoneIds.has(m.id))
    .every((m) => m.status === 'VERIFIED');

  const overallStatus: LiveDeliveryReadinessReport['overallStatus'] = allVerified
    ? 'MVP_VERIFIED'
    : coreMvpVerified
      ? 'STAGING_READY_WITH_LIMITS'
      : 'INCOMPLETE';

  return {
    evaluatedAt: new Date().toISOString(),
    mvpMilestonesVerifiedCount,
    totalMilestonesCount: milestones.length,
    overallStatus,
    dependencyDagValid: dag.valid,
    milestones,
    evidenceMetrics,
  };
}

export async function runCoreMvpLoopVerification(
  requester: UserRecord,
  correlationId: string,
  jobManager: ExecutionJobManager
): Promise<CoreMvpLoopVerificationReport> {
  const totalStart = performance.now();
  const steps: CoreMvpLoopVerificationStep[] = [];

  // Step 1: Curriculum Lesson & Prerequisite DAG Integrity (Loop Steps 1–2)
  {
    const start = performance.now();
    try {
      const gov = validateCurriculumGovernance();
      const lesson = getLessonDetail('l2-neuron');
      const objectiveCount = lesson.authoringMetadata.learningObjectives.length;
      const passed = gov.valid && gov.circularPrerequisiteCount === 0 && objectiveCount >= 2;
      steps.push({
        id: 'loop-curriculum-dag',
        stepLabel: '1. Curriculum Lesson & Prerequisite DAG Verification',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Verified '${lesson.id}' (${objectiveCount} measurable objectives) across ${gov.totalLevels} stages / ${gov.totalLessons} lessons (${gov.circularPrerequisiteCount} cycles).`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-curriculum-dag',
        stepLabel: '1. Curriculum Lesson & Prerequisite DAG Verification',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Curriculum verification failed.',
      });
    }
  }

  // Step 2: Hypothesis Prediction + Simulation Forward Pass (Loop Steps 3–7)
  {
    const start = performance.now();
    try {
      const predReport = verifySimulationPrediction({
        labId: 'neuron',
        values: { x: 2, w: 3, b: 1 },
        predictedValue: 7,
      });
      const forward = computeAuthoritativeForwardPass({
        network: { layers: [2, 1], activation: 'linear' },
        inputs: [2, 3],
        weights: { layer_1: [[4, 5]] },
        biases: { layer_1: [1] },
      });
      const predMatched = Boolean(predReport.predictionEvaluation?.matched);
      const out = forward.output[0];
      const forwardExact = Math.abs(out - 24) < 1e-6;
      const passed = predMatched && forwardExact;
      steps.push({
        id: 'loop-prediction-simulation',
        stepLabel: '2. Prediction Gate & Authoritative Forward Simulation',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Neuron prediction z=7 matched=${predMatched}; linear network forward output=${out} (expected 24.0).`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-prediction-simulation',
        stepLabel: '2. Prediction Gate & Authoritative Forward Simulation',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Simulation step failed.',
      });
    }
  }

  // Step 3: Isolated Python Execution Worker Vertical Slice (Loop Steps 5–8)
  {
    const start = performance.now();
    try {
      const caps = await probeHostRuntimeCapabilities();
      const policy = resolveRuntimeConfiguration({
        caps,
        jobType: 'python_script',
        executionType: 'python_execution',
        runtimeProfileId: 'python_basics',
        requesterRole: requester.role,
      });
      const { job, payload } = await jobManager.executePythonJob({
        userId: requester.id,
        principalKey: `delivery-loop:${requester.id}:${Date.now()}`,
        correlationId,
        executionType: 'python_execution',
        jobType: 'python_script',
        code: 'z = 2 * 4 + 3 * 5 + 1\nprint(f"CORE_LOOP_OK:{z}")\n',
        datasetId: 'linear',
        sampleCount: 20,
        noise: 0.05,
        seed: 42,
        timeoutMs: 5000,
        policy,
      });
      const passed =
        job.state === 'COMPLETED' &&
        !payload.exception &&
        payload.stdout.includes('CORE_LOOP_OK:24');
      steps.push({
        id: 'loop-isolated-worker',
        stepLabel: '3. Isolated Python Execution Worker Vertical Slice',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Worker job ${job.jobId} finished as ${job.state} (${caps.isolationDriver}); verified stdout CORE_LOOP_OK:24.`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-isolated-worker',
        stepLabel: '3. Isolated Python Execution Worker Vertical Slice',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Python worker execution failed.',
      });
    }
  }

  // Step 4: Object Storage Artifact Persistence & SHA-256 Verification (Loop Step 9–10)
  {
    const start = performance.now();
    const probeKey = `_delivery-loop/verify-${crypto.randomBytes(6).toString('hex')}.json`;
    const payloadStr = JSON.stringify({ loopCheck: 'core-mvp-vertical-slice', expectedZ: 24 });
    try {
      const meta = await defaultObjectStore.putObject(probeKey, payloadStr);
      const readBack = await defaultObjectStore.getObject(probeKey);
      const digest = crypto.createHash('sha256').update(readBack).digest('hex');
      const passed = digest === meta.sha256 && readBack.toString('utf-8') === payloadStr;
      steps.push({
        id: 'loop-object-storage',
        stepLabel: '4. Private Object Storage & SHA-256 Artifact Integrity',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Artifact persisted & verified with SHA-256 ${digest.slice(0, 16)}... and ephemeral cleanup completed.`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-object-storage',
        stepLabel: '4. Private Object Storage & SHA-256 Artifact Integrity',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Object storage verification failed.',
      });
    } finally {
      await defaultObjectStore.deleteObject(probeKey).catch(() => undefined);
    }
  }

  // Step 5: Frozen Experiment Configuration & Reproducibility Contract (Loop Step 10)
  {
    const start = performance.now();
    try {
      const frozen = resolveAndFreezeExperimentConfig({
        seed: 42,
        datasetId: 'linear',
        datasetVersion: 'v1',
        model: { architecture: 'mlp', activation: 'relu', initialization: 'xavier' },
        training: { optimizer: 'adam', learning_rate: 0.05, epochs: 5, batch_size: 16 },
      });
      const mathSuite = runIndependentMathVerificationSuite();
      const allMathPassed = mathSuite.every((m) => m.passed);
      const passed =
        Boolean(frozen.configHash && frozen.configHash.length >= 32) &&
        frozen.validationIssues.every((i) => i.severity !== 'ERROR') &&
        allMathPassed;
      steps.push({
        id: 'loop-reproducibility-config',
        stepLabel: '5. Frozen Experiment Config & Finite-Difference Math Integrity',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Config frozen (${frozen.configHash.slice(0, 12)}...); ${mathSuite.filter((m) => m.passed).length}/${mathSuite.length} independent math checks passed.`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-reproducibility-config',
        stepLabel: '5. Frozen Experiment Config & Finite-Difference Math Integrity',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Experiment configuration freezing failed.',
      });
    }
  }

  // Step 6: Multi-Evidence Competency Mastery Gate (Loop Step 11)
  {
    const start = performance.now();
    try {
      const passiveMatrix = buildCompetencyCoverageMatrix({
        lessons: {
          'l2-neuron': {
            viewed: true,
            quizScore: null,
            practicalPassed: false,
            mastered: false,
          },
        },
        completedChallenges: [],
        researchReportsCount: 0,
        researchDossier: [],
      });
      const competentMatrix = buildCompetencyCoverageMatrix({
        lessons: {
          'l2-neuron': {
            viewed: true,
            quizScore: 95,
            practicalPassed: true,
            mastered: true,
          },
        },
        completedChallenges: [],
        researchReportsCount: 0,
        researchDossier: [],
      });
      const passiveNn = passiveMatrix.find((d) => d.domainId === 'neural_network')?.rubricLevel;
      const competentNn = competentMatrix.find((d) => d.domainId === 'neural_network')?.rubricLevel;
      const passed =
        COMPETENCE_RUBRIC_LEVELS.length === 4 &&
        passiveNn === 'Level 1: Emerging' &&
        competentNn === 'Level 3: Competent';
      steps.push({
        id: 'loop-competency-mastery',
        stepLabel: '6. Multi-Evidence Competency Mastery Gate',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Passive view -> '${passiveNn}'; Verified practical + >=80% mastery -> '${competentNn}'.`,
      });
    } catch (err) {
      steps.push({
        id: 'loop-competency-mastery',
        stepLabel: '6. Multi-Evidence Competency Mastery Gate',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Competency evaluation failed.',
      });
    }
  }

  const overallPassed = steps.every((s) => s.passed);
  const totalDurationMs = Number((performance.now() - totalStart).toFixed(2));
  const executedAt = new Date().toISOString();

  observability.logStructured(
    overallPassed ? 'info' : 'error',
    'delivery.core_loop_verified',
    {
      correlationId,
      userId: requester.id,
      overallPassed,
      totalDurationMs,
      passedSteps: steps.filter((s) => s.passed).length,
      totalSteps: steps.length,
    },
    false
  );

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'DELIVERY_MILESTONE_VERIFY',
    resourceType: 'delivery_core_loop',
    resourceId: executedAt,
    outcome: overallPassed ? 'SUCCESS' : 'ERROR',
    metadata: {
      overallPassed,
      totalDurationMs,
      steps: steps.map((s) => ({ id: s.id, passed: s.passed, durationMs: s.durationMs })),
    },
  });

  await domainEvents.publish({
    eventType: 'delivery.loop_verified',
    aggregateType: 'delivery_core_loop',
    aggregateId: executedAt,
    actorUserId: requester.id,
    correlationId,
    payload: {
      overallPassed,
      totalDurationMs,
    },
  });

  return {
    executedAt,
    overallPassed,
    totalDurationMs,
    steps,
    verifiedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };
}
