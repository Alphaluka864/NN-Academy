import 'dotenv/config';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import {
  challenges,
  conceptPrerequisites,
  concepts,
  courses,
  datasets,
  datasetVersions,
  glossaryTerms,
  hints,
  laboratories,
  lessonConcepts,
  lessons,
  modules,
  roles,
} from './schema.ts';
import { CURRICULUM_LEVELS } from '../data/curriculum.ts';
import { ENGINEERING_CHALLENGES } from '../data/challenges.ts';
import { GLOSSARY_TERMS } from '../engine/glossary.ts';
import { listLaboratoryDescriptors } from '../backend/modules/laboratory.ts';

const BUILTIN_DATASET_SEEDS = [
  {
    id: 'xor',
    name: 'XOR Parity Classification',
    description: 'Classic non-linearly separable 2D XOR classification quadrants.',
    sampleCount: 80,
    schemaJson: { features: ['x1', 'x2'], target: 'y_binary' },
    metadataJson: { linearlySeparable: false, defaultNoise: 0.08 },
  },
  {
    id: 'circle',
    name: 'Concentric Rings (Circle)',
    description: 'Inner vs outer radial rings requiring nonlinear radial decision boundaries.',
    sampleCount: 88,
    schemaJson: { features: ['x1', 'x2'], target: 'y_binary' },
    metadataJson: { linearlySeparable: false, requiresRadialFeatureOrHiddenLayer: true },
  },
  {
    id: 'moons',
    name: 'Two Interleaving Moons',
    description: 'Interlocking half-moon manifolds for testing capacity and regularization.',
    sampleCount: 88,
    schemaJson: { features: ['x1', 'x2'], target: 'y_binary' },
    metadataJson: { linearlySeparable: false, defaultNoise: 0.08 },
  },
  {
    id: 'spiral',
    name: 'Two-Arm Non-Convex Spiral',
    description: 'High-curvature dual spiral requiring multi-layer feature composition.',
    sampleCount: 120,
    schemaJson: { features: ['x1', 'x2'], target: 'y_binary' },
    metadataJson: { linearlySeparable: false, difficulty: 'hard' },
  },
  {
    id: 'linear',
    name: 'Linearly Separable Half-Plane',
    description: 'Clean linear margin dataset for perceptron baseline verification.',
    sampleCount: 80,
    schemaJson: { features: ['x1', 'x2'], target: 'y_binary' },
    metadataJson: { linearlySeparable: true },
  },
];

const EXEC_TYPE_MAP: Record<string, string> = {
  browser_simulation: 'BROWSER_SIMULATION',
  python_execution: 'PYTHON_EXECUTION',
  pytorch_execution: 'PYTORCH_EXECUTION',
  pre_recorded_demonstration: 'RECORDED_DEMONSTRATION',
};

export async function seedAcademyCatalog(): Promise<{
  rolesCount: number;
  modulesCount: number;
  lessonsCount: number;
  conceptsCount: number;
  laboratoriesCount: number;
  challengesCount: number;
  datasetsCount: number;
}> {
  if (!isDatabaseConfigured()) {
    throw new Error('Cloud SQL environment variables are not configured.');
  }

  return db.transaction(async (tx) => {
    // 1. Roles
    const roleSpecs = [
      { name: 'LEARNER', description: 'Standard academy learner with access to labs, curriculum, and owned experiments.' },
      { name: 'INSTRUCTOR', description: 'Course instructor with access to curriculum authoring and cohort observability.' },
      { name: 'ADMINISTRATOR', description: 'Platform administrator with full system governance and audit access.' },
    ];
    for (const r of roleSpecs) {
      await tx.insert(roles).values(r).onConflictDoNothing({ target: roles.name });
    }

    // 2. Course
    const courseSlug = 'neural-network-engineering-academy';
    await tx
      .insert(courses)
      .values({
        title: 'Neural Network Engineering Mastery',
        slug: courseSlug,
        description:
          'Progressive 16-stage curriculum spanning AI foundations, linear algebra & calculus, backpropagation, failure diagnostics, PyTorch engineering, MLOps, and reproducible research.',
        difficulty: 'PROGRESSIVE',
        status: 'PUBLISHED',
        version: 1,
      })
      .onConflictDoNothing({ target: courses.slug });

    const [courseRow] = await tx
      .select()
      .from(courses)
      .where(eq(courses.slug, courseSlug))
      .limit(1);

    // 3. Modules & Lessons
    const lessonIdBySlug = new Map<string, string>();
    const lessonIdByLabId = new Map<string, string>();
    let modulesCount = 0;
    let lessonsCount = 0;

    for (const lvl of CURRICULUM_LEVELS) {
      await tx
        .insert(modules)
        .values({
          courseId: courseRow.id,
          slug: lvl.id,
          title: lvl.title,
          description: lvl.objective,
          sequenceNumber: lvl.levelNumber,
          status: 'PUBLISHED',
        })
        .onConflictDoNothing({ target: modules.slug });

      const [modRow] = await tx
        .select()
        .from(modules)
        .where(eq(modules.slug, lvl.id))
        .limit(1);
      modulesCount += 1;

      for (let i = 0; i < lvl.lessons.length; i += 1) {
        const lesson = lvl.lessons[i];
        await tx
          .insert(lessons)
          .values({
            moduleId: modRow.id,
            slug: lesson.id,
            title: lesson.title,
            contentJson: {
              subtitle: lesson.subtitle,
              coreProblem: lesson.realWorldProblem,
              mechanismExplanation: lesson.internalMechanism,
              mathematicalIntuition: lesson.equation,
              failureCase: lesson.failureAnalysis[0]?.mode ?? null,
            },
            learningObjectivesJson: lesson.summaryPoints,
            difficultyLevel: Math.max(1, Math.min(5, Math.ceil((lvl.levelNumber + 1) / 3))),
            sequenceNumber: i + 1,
            estimatedMinutes: lesson.estimatedMinutes,
            version: 1,
            status: 'PUBLISHED',
          })
          .onConflictDoNothing({ target: lessons.slug });

        const [lessonRow] = await tx
          .select()
          .from(lessons)
          .where(eq(lessons.slug, lesson.id))
          .limit(1);
        lessonIdBySlug.set(lesson.id, lessonRow.id);
        lessonIdByLabId.set(lesson.labId, lessonRow.id);
        lessonsCount += 1;
      }
    }

    // 4. Concepts, Prerequisites & Glossary Terms
    const conceptIdBySlug = new Map<string, string>();
    let conceptsCount = 0;

    for (const term of GLOSSARY_TERMS) {
      await tx
        .insert(concepts)
        .values({
          slug: term.id,
          name: term.term,
          simpleDefinition: term.beginnerExplanation,
          technicalDefinition: term.technicalDefinition,
          practicalExample: term.visualExample,
          domain: term.relatedLabs[0] ?? 'foundations',
        })
        .onConflictDoNothing({ target: concepts.slug });

      const [cRow] = await tx
        .select()
        .from(concepts)
        .where(eq(concepts.slug, term.id))
        .limit(1);
      conceptIdBySlug.set(term.id, cRow.id);
      conceptsCount += 1;

      const existingGlossary = await tx
        .select()
        .from(glossaryTerms)
        .where(eq(glossaryTerms.conceptId, cRow.id))
        .limit(1);
      if (!existingGlossary[0]) {
        await tx.insert(glossaryTerms).values({
          conceptId: cRow.id,
          term: term.term,
          pronunciation: term.symbol,
          explanation: term.beginnerExplanation,
          technicalNotes: `${term.mathNotation} — ${term.technicalDefinition}`,
        });
      }

      for (const relLab of term.relatedLabs) {
        const lid = lessonIdByLabId.get(relLab);
        if (lid) {
          await tx
            .insert(lessonConcepts)
            .values({
              lessonId: lid,
              conceptId: cRow.id,
              importance: 'CORE',
            })
            .onConflictDoNothing();
        }
      }
    }

    // DAG-verified core concept prerequisites
    const prereqPairs: Array<[string, string]> = [
      ['activation', 'weight'],
      ['activation', 'bias'],
      ['gradient', 'loss'],
      ['gradient', 'activation'],
      ['epoch', 'gradient'],
    ];
    for (const [slug, prereqSlug] of prereqPairs) {
      const cid = conceptIdBySlug.get(slug);
      const pid = conceptIdBySlug.get(prereqSlug);
      if (cid && pid && cid !== pid) {
        await tx
          .insert(conceptPrerequisites)
          .values({ conceptId: cid, prerequisiteConceptId: pid })
          .onConflictDoNothing();
      }
    }

    // 5. Laboratories
    const labs = listLaboratoryDescriptors();
    const labIdBySlug = new Map<string, string>();
    for (const lab of labs) {
      await tx
        .insert(laboratories)
        .values({
          slug: lab.labId,
          lessonId: lessonIdByLabId.get(lab.labId) ?? null,
          title: lab.title,
          description: lab.coreGoal,
          learningObjectivesJson: [lab.coreGoal],
          supportedModesJson: lab.modesSupported,
          difficultyLevel: lab.primaryExecutionType === 'browser_simulation' ? 1 : 3,
          executionType: EXEC_TYPE_MAP[lab.primaryExecutionType] ?? 'BROWSER_SIMULATION',
          version: 1,
          status: 'PUBLISHED',
        })
        .onConflictDoNothing({ target: laboratories.slug });

      const [labRow] = await tx
        .select()
        .from(laboratories)
        .where(eq(laboratories.slug, lab.labId))
        .limit(1);
      labIdBySlug.set(lab.labId, labRow.id);
    }

    // 6. Challenges & Hints
    for (const ch of ENGINEERING_CHALLENGES) {
      const diffLevel =
        ch.difficulty === 'Foundation'
          ? 1
          : ch.difficulty === 'Intermediate'
            ? 2
            : ch.difficulty === 'Advanced'
              ? 3
              : 4;
      await tx
        .insert(challenges)
        .values({
          slug: ch.id,
          lessonId: lessonIdByLabId.get(ch.recommendedLab) ?? null,
          laboratoryId: labIdBySlug.get(ch.recommendedLab) ?? null,
          title: ch.title,
          description: ch.problemStatement,
          challengeType: 'engineering',
          difficultyLevel: diffLevel,
          assessmentRulesJson: { acceptanceCriteria: ch.acceptanceCriteria },
          status: 'ACTIVE',
        })
        .onConflictDoNothing({ target: challenges.slug });

      const [chRow] = await tx
        .select()
        .from(challenges)
        .where(eq(challenges.slug, ch.id))
        .limit(1);

      await tx
        .insert(hints)
        .values({
          challengeId: chRow.id,
          hintLevel: 1,
          content: ch.hint,
        })
        .onConflictDoNothing();
    }

    // 7. Built-in Datasets & Immutable v1 Versions
    for (const ds of BUILTIN_DATASET_SEEDS) {
      await tx
        .insert(datasets)
        .values({
          id: ds.id,
          name: ds.name,
          description: ds.description,
          datasetType: 'synthetic',
          version: '1.0.0',
          visibility: 'PUBLIC',
          isPublic: true,
          schemaJson: ds.schemaJson,
          sampleCount: ds.sampleCount,
          metadataJson: ds.metadataJson,
        })
        .onConflictDoNothing({ target: datasets.id });

      const existingVer = await tx
        .select()
        .from(datasetVersions)
        .where(eq(datasetVersions.datasetId, ds.id))
        .limit(1);

      if (!existingVer[0]) {
        const checksum = crypto
          .createHash('sha256')
          .update(JSON.stringify(ds))
          .digest('hex');
        const [ver] = await tx
          .insert(datasetVersions)
          .values({
            datasetId: ds.id,
            versionNumber: 1,
            fileFormat: 'synthetic-generator',
            sizeBytes: ds.sampleCount * 24,
            checksumSha256: checksum,
            rowCount: ds.sampleCount,
            featureMetadataJson: ds.schemaJson,
            preprocessingMetadataJson: ds.metadataJson,
            isImmutable: true,
          })
          .returning();

        await tx
          .update(datasets)
          .set({ currentVersionId: ver.id })
          .where(eq(datasets.id, ds.id));
      }
    }

    return {
      rolesCount: roleSpecs.length,
      modulesCount,
      lessonsCount,
      conceptsCount,
      laboratoriesCount: labs.length,
      challengesCount: ENGINEERING_CHALLENGES.length,
      datasetsCount: BUILTIN_DATASET_SEEDS.length,
    };
  });
}

// Allow direct CLI execution: npx tsx src/db/seed.ts
const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('seed.ts');

if (isCli) {
  seedAcademyCatalog()
    .then((summary) => {
      console.log('Catalog seed complete:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Catalog seed failed:', err);
      process.exit(1);
    });
}
