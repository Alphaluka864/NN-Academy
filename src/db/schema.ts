import { relations, sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. IDENTITY & ACCESS MANAGEMENT DOMAIN (Document 06 Section 5)
// ============================================================================

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    publicId: uuid('public_id').defaultRandom().notNull().unique(),
    uid: text('uid').notNull().unique(),
    email: varchar('email', { length: 255 }).notNull(),
    username: varchar('username', { length: 100 }),
    displayName: varchar('display_name', { length: 150 }),
    role: varchar('role', { length: 30 }).notNull().default('learner'),
    status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    preferencesJson: jsonb('preferences_json').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_uid_idx').on(table.uid),
    uniqueIndex('users_public_id_idx').on(table.publicId),
    uniqueIndex('users_username_idx').on(table.username),
    index('users_email_idx').on(table.email),
    check(
      'users_status_check',
      sql`${table.status} IN ('ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DISABLED')`
    ),
  ]
);

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userRoles = pgTable(
  'user_roles',
  {
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: uuid('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId] }),
    index('user_roles_user_role_idx').on(table.userId, table.roleId),
  ]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionTokenHash: text('session_token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('user_sessions_user_idx').on(table.userId, table.expiresAt)]
);

// ============================================================================
// 2. LEARNING & CURRICULUM DOMAIN (Document 06 Section 6)
// ============================================================================

export const courses = pgTable('courses', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 200 }).notNull().unique(),
  description: text('description').notNull().default(''),
  difficulty: varchar('difficulty', { length: 30 }).notNull().default('PROGRESSIVE'),
  status: varchar('status', { length: 30 }).notNull().default('PUBLISHED'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const modules = pgTable(
  'modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .references(() => courses.id, { onDelete: 'cascade' })
      .notNull(),
    slug: varchar('slug', { length: 200 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    sequenceNumber: integer('sequence_number').notNull(),
    status: varchar('status', { length: 30 }).notNull().default('PUBLISHED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('modules_course_seq_idx').on(table.courseId, table.sequenceNumber),
    check('modules_seq_check', sql`${table.sequenceNumber} >= 0`),
  ]
);

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .references(() => modules.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 200 }).notNull().unique(),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().default({}).notNull(),
    learningObjectivesJson: jsonb('learning_objectives_json').$type<string[]>().default([]).notNull(),
    difficultyLevel: smallint('difficulty_level').notNull().default(1),
    sequenceNumber: integer('sequence_number').notNull(),
    estimatedMinutes: integer('estimated_minutes').notNull().default(15),
    version: integer('version').notNull().default(1),
    status: varchar('status', { length: 30 }).notNull().default('PUBLISHED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('lessons_module_seq_idx').on(table.moduleId, table.sequenceNumber),
    check('lessons_difficulty_check', sql`${table.difficultyLevel} BETWEEN 1 AND 5`),
    check('lessons_minutes_check', sql`${table.estimatedMinutes} > 0`),
  ]
);

export const concepts = pgTable('concepts', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 200 }).notNull().unique(),
  simpleDefinition: text('simple_definition').notNull(),
  technicalDefinition: text('technical_definition').notNull(),
  practicalExample: text('practical_example').notNull().default(''),
  domain: varchar('domain', { length: 100 }).notNull().default('foundations'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const lessonConcepts = pgTable(
  'lesson_concepts',
  {
    lessonId: uuid('lesson_id')
      .references(() => lessons.id, { onDelete: 'cascade' })
      .notNull(),
    conceptId: uuid('concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
    importance: varchar('importance', { length: 30 }).notNull().default('CORE'),
  },
  (table) => [primaryKey({ columns: [table.lessonId, table.conceptId] })]
);

export const conceptPrerequisites = pgTable(
  'concept_prerequisites',
  {
    conceptId: uuid('concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
    prerequisiteConceptId: uuid('prerequisite_concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conceptId, table.prerequisiteConceptId] }),
    check(
      'concept_prereq_no_self_loop',
      sql`${table.conceptId} <> ${table.prerequisiteConceptId}`
    ),
  ]
);

export const glossaryTerms = pgTable(
  'glossary_terms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conceptId: uuid('concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
    term: varchar('term', { length: 200 }).notNull(),
    pronunciation: varchar('pronunciation', { length: 200 }),
    explanation: text('explanation').notNull(),
    technicalNotes: text('technical_notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('glossary_terms_concept_idx').on(table.conceptId)]
);

// ============================================================================
// 3. LEARNER PROGRESS & COMPETENCY DOMAIN (Document 06 Section 7)
// ============================================================================

export const learningProgress = pgTable(
  'learning_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lessonsJson: jsonb('lessons_json').$type<Record<string, unknown>>().default({}).notNull(),
    completedChallengesJson: jsonb('completed_challenges_json').$type<string[]>().default([]).notNull(),
    researchReportsCount: integer('research_reports_count').default(0).notNull(),
    researchDossierJson: jsonb('research_dossier_json').$type<unknown[]>().default([]).notNull(),
    labProgressionJson: jsonb('lab_progression_json').$type<Record<string, unknown>>().default({}).notNull(),
    labNotebooksJson: jsonb('lab_notebooks_json').$type<Record<string, unknown>>().default({}).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('learning_progress_user_idx').on(table.userId)]
);

export const lessonProgressRecords = pgTable(
  'lesson_progress_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lessonSlug: varchar('lesson_slug', { length: 200 }).notNull(),
    lessonId: uuid('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 30 }).notNull().default('NOT_STARTED'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('lesson_progress_user_slug_idx').on(table.userId, table.lessonSlug),
    check(
      'lesson_progress_status_check',
      sql`${table.status} IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NEEDS_REVIEW')`
    ),
  ]
);

export const learnerCompetencies = pgTable(
  'learner_competencies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conceptId: uuid('concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
    competencyLevel: varchar('competency_level', { length: 30 }).notNull().default('NOVICE'),
    evidenceCount: integer('evidence_count').notNull().default(0),
    lastDemonstratedAt: timestamp('last_demonstrated_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('learner_competencies_user_concept_idx').on(table.userId, table.conceptId),
    check(
      'learner_competencies_level_check',
      sql`${table.competencyLevel} IN ('NOVICE', 'DEVELOPING', 'COMPETENT', 'PROFICIENT', 'MASTERED')`
    ),
  ]
);

export const competencyEvidence = pgTable(
  'competency_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conceptId: uuid('concept_id')
      .references(() => concepts.id, { onDelete: 'cascade' })
      .notNull(),
    evidenceType: varchar('evidence_type', { length: 50 }).notNull(),
    sourceId: varchar('source_id', { length: 120 }).notNull(),
    independentPerformance: boolean('independent_performance').notNull().default(true),
    score: numeric('score', { precision: 6, scale: 3 }).notNull(),
    evidenceMetadataJson: jsonb('evidence_metadata_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('competency_evidence_user_concept_idx').on(table.userId, table.conceptId)]
);

export const learningRecommendations = pgTable(
  'learning_recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recommendationType: varchar('recommendation_type', { length: 50 }).notNull(),
    targetType: varchar('target_type', { length: 50 }).notNull(),
    targetId: varchar('target_id', { length: 120 }).notNull(),
    explanation: text('explanation').notNull(),
    priority: smallint('priority').notNull().default(1),
    status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('learning_recommendations_user_idx').on(table.userId, table.status)]
);

// ============================================================================
// 4. STORAGE / ARTIFACT METADATA DOMAIN (Document 06 Section 13)
// ============================================================================

export const storageObjects = pgTable(
  'storage_objects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    objectKey: text('object_key').notNull().unique(),
    storageProvider: varchar('storage_provider', { length: 50 }).notNull().default('local-fs'),
    contentType: varchar('content_type', { length: 150 }).notNull().default('application/json'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('AVAILABLE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('storage_objects_owner_idx').on(table.ownerId),
    check('storage_objects_size_check', sql`${table.sizeBytes} >= 0`),
    check(
      'storage_objects_status_check',
      sql`${table.status} IN ('PENDING_UPLOAD', 'AVAILABLE', 'QUARANTINED', 'DELETING', 'DELETED', 'FAILED')`
    ),
  ]
);

export const artifactReferences = pgTable(
  'artifact_references',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storageObjectId: uuid('storage_object_id')
      .references(() => storageObjects.id, { onDelete: 'cascade' })
      .notNull(),
    artifactType: varchar('artifact_type', { length: 50 }).notNull(),
    sourceEntityType: varchar('source_entity_type', { length: 50 }).notNull(),
    sourceEntityId: varchar('source_entity_id', { length: 120 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('artifact_refs_obj_idx').on(table.storageObjectId),
    index('artifact_refs_source_idx').on(table.sourceEntityType, table.sourceEntityId),
  ]
);

// ============================================================================
// 5. LABORATORY & EXPERIMENT DEFINITION DOMAIN (Document 06 Section 8)
// ============================================================================

export const laboratories = pgTable(
  'laboratories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    lessonId: uuid('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    learningObjectivesJson: jsonb('learning_objectives_json').$type<string[]>().default([]).notNull(),
    supportedModesJson: jsonb('supported_modes_json').$type<string[]>().default([]).notNull(),
    difficultyLevel: smallint('difficulty_level').notNull().default(1),
    executionType: varchar('execution_type', { length: 50 }).notNull().default('BROWSER_SIMULATION'),
    version: integer('version').notNull().default(1),
    status: varchar('status', { length: 30 }).notNull().default('PUBLISHED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      'laboratories_exec_type_check',
      sql`${table.executionType} IN ('BROWSER_SIMULATION', 'PYTHON_EXECUTION', 'PYTORCH_EXECUTION', 'RECORDED_DEMONSTRATION')`
    ),
  ]
);

export const laboratorySessions = pgTable(
  'laboratory_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    laboratoryId: uuid('laboratory_id')
      .references(() => laboratories.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    learningMode: varchar('learning_mode', { length: 30 }).notNull().default('LEARN'),
    difficultyLevel: smallint('difficulty_level').notNull().default(1),
    sessionStateJson: jsonb('session_state_json').$type<Record<string, unknown>>().default({}).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [index('lab_sessions_user_started_idx').on(table.userId, table.startedAt)]
);

export const experimentDefinitions = pgTable(
  'experiment_definitions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    laboratoryId: uuid('laboratory_id')
      .references(() => laboratories.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    configurationSchemaJson: jsonb('configuration_schema_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    defaultConfigurationJson: jsonb('default_configuration_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    expectedObservationsJson: jsonb('expected_observations_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    validationRulesJson: jsonb('validation_rules_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exp_defs_lab_idx').on(table.laboratoryId)]
);

// ============================================================================
// 6. RESEARCH MANAGEMENT DOMAIN (Document 06 Section 14)
// ============================================================================

export const researchProjects = pgTable(
  'research_projects',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 250 }).notNull(),
    researchQuestion: text('research_question').notNull(),
    researchArea: varchar('research_area', { length: 150 }).notNull().default('neural-networks'),
    baselineSummary: text('baseline_summary').notNull().default(''),
    status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('research_projects_user_idx').on(table.userId, table.createdAt)]
);

export const researchMembers = pgTable(
  'research_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    researchProjectId: text('research_project_id')
      .references(() => researchProjects.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    permission: varchar('permission', { length: 30 }).notNull().default('COLLABORATE'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('research_members_proj_user_idx').on(table.researchProjectId, table.userId)]
);

export const researchQuestions = pgTable(
  'research_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    researchProjectId: text('research_project_id')
      .references(() => researchProjects.id, { onDelete: 'cascade' })
      .notNull(),
    question: text('question').notNull(),
    rationale: text('rationale').notNull().default(''),
    status: varchar('status', { length: 30 }).notNull().default('OPEN'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('research_questions_proj_idx').on(table.researchProjectId)]
);

export const hypotheses = pgTable(
  'hypotheses',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .references(() => researchProjects.id, { onDelete: 'cascade' })
      .notNull(),
    researchQuestionId: uuid('research_question_id').references(() => researchQuestions.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    statement: text('statement').notNull(),
    experimentDesign: text('experiment_design').notNull(),
    independentVariablesJson: jsonb('independent_variables_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    dependentVariablesJson: jsonb('dependent_variables_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    controlsJson: jsonb('controls_json').$type<Record<string, unknown>>().default({}).notNull(),
    expectedOutcome: text('expected_outcome').notNull().default(''),
    verdict: varchar('verdict', { length: 30 }).notNull().default('OPEN'),
    evidenceSummary: text('evidence_summary').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('hypotheses_project_idx').on(table.projectId),
    index('hypotheses_user_idx').on(table.userId),
  ]
);

// ============================================================================
// 7. ENGINEERING: DATASETS, EXPERIMENTS, EXECUTION, MODELS (Document 06 Sec 8, 10-12)
// ============================================================================

export const datasets = pgTable(
  'datasets',
  {
    id: text('id').primaryKey(),
    ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    datasetType: varchar('dataset_type', { length: 50 }).notNull().default('synthetic'),
    version: varchar('version', { length: 32 }).notNull(),
    visibility: varchar('visibility', { length: 30 }).notNull().default('PUBLIC'),
    isPublic: boolean('is_public').default(true).notNull(),
    currentVersionId: uuid('current_version_id'),
    schemaJson: jsonb('schema_json').$type<Record<string, unknown>>().default({}).notNull(),
    sampleCount: integer('sample_count').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('datasets_owner_idx').on(table.ownerUserId, table.createdAt),
    check('datasets_sample_count_check', sql`${table.sampleCount} >= 0`),
    check('datasets_visibility_check', sql`${table.visibility} IN ('PRIVATE', 'SHARED', 'PUBLIC')`),
  ]
);

export const datasetVersions = pgTable(
  'dataset_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    datasetId: text('dataset_id')
      .references(() => datasets.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    storageObjectId: uuid('storage_object_id').references(() => storageObjects.id, {
      onDelete: 'restrict',
    }),
    fileFormat: varchar('file_format', { length: 50 }).notNull().default('json'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull().default(''),
    rowCount: bigint('row_count', { mode: 'number' }).notNull().default(0),
    featureMetadataJson: jsonb('feature_metadata_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    preprocessingMetadataJson: jsonb('preprocessing_metadata_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    isImmutable: boolean('is_immutable').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('dataset_versions_ds_ver_idx').on(table.datasetId, table.versionNumber),
    check('dataset_versions_num_check', sql`${table.versionNumber} >= 1`),
  ]
);

export const datasetAccess = pgTable(
  'dataset_access',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    datasetId: text('dataset_id')
      .references(() => datasets.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    permission: varchar('permission', { length: 30 }).notNull().default('READ'),
    grantedBy: integer('granted_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('dataset_access_ds_user_idx').on(table.datasetId, table.userId),
    check(
      'dataset_access_perm_check',
      sql`${table.permission} IN ('READ', 'USE_IN_EXPERIMENT', 'EDIT', 'MANAGE')`
    ),
  ]
);

export const experiments = pgTable(
  'experiments',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    labId: text('lab_id').notNull(),
    experimentDefinitionId: uuid('experiment_definition_id').references(
      () => experimentDefinitions.id,
      { onDelete: 'set null' }
    ),
    laboratorySessionId: uuid('laboratory_session_id').references(() => laboratorySessions.id, {
      onDelete: 'set null',
    }),
    researchProjectId: text('research_project_id').references(() => researchProjects.id, {
      onDelete: 'set null',
    }),
    title: varchar('title', { length: 200 }).notNull(),
    objective: text('objective').notNull().default(''),
    hypothesis: text('hypothesis').notNull().default(''),
    executionType: varchar('execution_type', { length: 50 }).notNull().default('python_execution'),
    datasetId: text('dataset_id').notNull().default('xor'),
    datasetVersion: varchar('dataset_version', { length: 32 }).notNull().default('1.0.0'),
    modelConfigJson: jsonb('model_config_json').$type<Record<string, unknown>>().default({}).notNull(),
    hyperparametersJson: jsonb('hyperparameters_json').$type<Record<string, unknown>>().default({}).notNull(),
    configurationSnapshotJson: jsonb('configuration_snapshot_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    codeSnapshot: text('code_snapshot').notNull().default(''),
    seed: integer('seed').notNull().default(42),
    runtimeEnvironment: varchar('runtime_environment', { length: 120 })
      .notNull()
      .default('SERVER PYTHON WORKER'),
    resultsJson: jsonb('results_json').$type<Record<string, unknown>>().default({}),
    status: varchar('status', { length: 30 }).notNull().default('DRAFT'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('experiments_user_idx').on(table.userId, table.createdAt),
    index('experiments_lab_idx').on(table.labId),
    index('experiments_project_idx').on(table.researchProjectId),
  ]
);

export const executionJobs = pgTable(
  'execution_jobs',
  {
    jobId: text('job_id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    experimentId: text('experiment_id').references(() => experiments.id, { onDelete: 'set null' }),
    correlationId: text('correlation_id').notNull(),
    executionType: varchar('execution_type', { length: 50 }).notNull().default('python_execution'),
    jobType: varchar('job_type', { length: 50 }).notNull().default('python_script'),
    runtimeProfileId: varchar('runtime_profile_id', { length: 64 }).notNull().default('python_basics'),
    runtimeImageDigest: varchar('runtime_image_digest', { length: 128 }),
    datasetId: text('dataset_id').notNull().default('xor'),
    datasetVersionId: uuid('dataset_version_id'),
    state: varchar('state', { length: 30 }).notNull(),
    stateHistoryJson: jsonb('state_history_json')
      .$type<Array<{ state: string; timestamp: string }>>()
      .default([])
      .notNull(),
    resourceLimitsJson: jsonb('resource_limits_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    reproducibilityJson: jsonb('reproducibility_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    executionMetricsJson: jsonb('execution_metrics_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    workerReference: varchar('worker_reference', { length: 200 }).default('python3-isolated'),
    durationMs: integer('duration_ms'),
    exitStatus: text('exit_status'),
    errorCategory: text('error_category'),
    errorSummary: text('error_summary'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('execution_jobs_user_idx').on(table.userId, table.submittedAt),
    index('execution_jobs_corr_idx').on(table.correlationId),
    index('execution_jobs_state_idx').on(table.state, table.submittedAt),
    check(
      'execution_jobs_state_check',
      sql`${table.state} IN ('CREATED', 'QUEUED', 'SCHEDULED', 'PREPARING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCEL_REQUESTED', 'CANCELLED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED', 'REJECTED')`
    ),
  ]
);

export const executionJobEvents = pgTable(
  'execution_job_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    executionJobId: text('execution_job_id')
      .references(() => executionJobs.jobId, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: varchar('previous_status', { length: 30 }),
    newStatus: varchar('new_status', { length: 30 }).notNull(),
    eventType: varchar('event_type', { length: 50 }).notNull().default('STATE_TRANSITION'),
    eventMetadataJson: jsonb('event_metadata_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exec_job_events_job_idx').on(table.executionJobId, table.createdAt)]
);

export const executionLogs = pgTable(
  'execution_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    executionJobId: text('execution_job_id')
      .references(() => executionJobs.jobId, { onDelete: 'cascade' })
      .notNull(),
    logLevel: varchar('log_level', { length: 20 }).notNull().default('INFO'),
    message: text('message').notNull(),
    sequenceNumber: bigint('sequence_number', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exec_logs_job_seq_idx').on(table.executionJobId, table.sequenceNumber)]
);

export const experimentPredictions = pgTable(
  'experiment_predictions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    experimentId: text('experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    predictionJson: jsonb('prediction_json').$type<Record<string, unknown>>().default({}).notNull(),
    explanation: text('explanation').notNull().default(''),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exp_predictions_exp_idx').on(table.experimentId)]
);

export const experimentResults = pgTable(
  'experiment_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    experimentId: text('experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    executionJobId: text('execution_job_id').references(() => executionJobs.jobId, {
      onDelete: 'set null',
    }),
    resultDataJson: jsonb('result_data_json').$type<Record<string, unknown>>().default({}).notNull(),
    metricsJson: jsonb('metrics_json').$type<Record<string, unknown>>().default({}).notNull(),
    summary: text('summary').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exp_results_exp_idx').on(table.experimentId)]
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    storageObjectId: uuid('storage_object_id').references(() => storageObjects.id, {
      onDelete: 'set null',
    }),
    experimentId: text('experiment_id').references(() => experiments.id, { onDelete: 'set null' }),
    jobId: text('job_id').references(() => executionJobs.jobId, { onDelete: 'set null' }),
    kind: varchar('kind', { length: 50 }).notNull(),
    filename: text('filename').notNull(),
    mimeType: varchar('mime_type', { length: 150 }).notNull().default('application/json'),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    storageKey: text('storage_key').notNull().unique(),
    status: varchar('status', { length: 30 }).notNull().default('AVAILABLE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('artifacts_user_idx').on(table.userId),
    index('artifacts_exp_idx').on(table.experimentId),
    check(
      'artifacts_status_check',
      sql`${table.status} IN ('PENDING_UPLOAD', 'AVAILABLE', 'QUARANTINED', 'DELETING', 'DELETED', 'FAILED')`
    ),
  ]
);

export const models = pgTable(
  'models',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    experimentId: text('experiment_id').references(() => experiments.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    architectureTopology: varchar('architecture_topology', { length: 120 }).notNull(),
    framework: varchar('framework', { length: 50 }).notNull().default('python-stdlib'),
    parameterCount: integer('parameter_count').notNull().default(0),
    visibility: varchar('visibility', { length: 30 }).notNull().default('PRIVATE'),
    checkpointArtifactId: text('checkpoint_artifact_id').references(() => artifacts.id, {
      onDelete: 'set null',
    }),
    metricsJson: jsonb('metrics_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('models_user_idx').on(table.userId, table.createdAt),
    check('models_param_count_check', sql`${table.parameterCount} >= 0`),
  ]
);

export const modelVersions = pgTable(
  'model_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    modelId: text('model_id')
      .references(() => models.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    architectureConfigJson: jsonb('architecture_config_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    parameterCount: bigint('parameter_count', { mode: 'number' }).notNull().default(0),
    modelArtifactId: text('model_artifact_id').references(() => artifacts.id, {
      onDelete: 'restrict',
    }),
    trainingExperimentId: text('training_experiment_id').references(() => experiments.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('model_versions_mdl_ver_idx').on(table.modelId, table.versionNumber),
    check('model_versions_num_check', sql`${table.versionNumber} >= 1`),
  ]
);

export const modelEvaluations = pgTable(
  'model_evaluations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    modelVersionId: uuid('model_version_id')
      .references(() => modelVersions.id, { onDelete: 'cascade' })
      .notNull(),
    datasetVersionId: uuid('dataset_version_id')
      .references(() => datasetVersions.id, { onDelete: 'restrict' })
      .notNull(),
    evaluationMetricsJson: jsonb('evaluation_metrics_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    evaluationConfigJson: jsonb('evaluation_config_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    executionJobId: text('execution_job_id').references(() => executionJobs.jobId, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('model_evals_mv_idx').on(table.modelVersionId)]
);

export const researchExperiments = pgTable(
  'research_experiments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    researchProjectId: text('research_project_id')
      .references(() => researchProjects.id, { onDelete: 'cascade' })
      .notNull(),
    hypothesisId: text('hypothesis_id').references(() => hypotheses.id, { onDelete: 'set null' }),
    learnerExperimentId: text('learner_experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    experimentRole: varchar('experiment_role', { length: 50 }).notNull().default('TREATMENT'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('research_exp_proj_exp_idx').on(table.researchProjectId, table.learnerExperimentId),
  ]
);

// ============================================================================
// 8. ASSESSMENT & HINT SYSTEM DOMAIN (Document 06 Section 9)
// ============================================================================

export const challenges = pgTable(
  'challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    lessonId: uuid('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    laboratoryId: uuid('laboratory_id').references(() => laboratories.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    challengeType: varchar('challenge_type', { length: 50 }).notNull().default('engineering'),
    difficultyLevel: smallint('difficulty_level').notNull().default(1),
    assessmentRulesJson: jsonb('assessment_rules_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check('challenges_diff_check', sql`${table.difficultyLevel} BETWEEN 1 AND 5`)]
);

export const challengeAttempts = pgTable(
  'challenge_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeId: uuid('challenge_id')
      .references(() => challenges.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    submittedAnswerJson: jsonb('submitted_answer_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    score: numeric('score', { precision: 6, scale: 3 }).notNull(),
    passed: boolean('passed').notNull(),
    independentPerformance: boolean('independent_performance').notNull().default(true),
    feedbackJson: jsonb('feedback_json').$type<Record<string, unknown>>().default({}).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('challenge_attempts_user_ch_idx').on(table.userId, table.challengeId, table.submittedAt),
    check('challenge_attempts_score_check', sql`${table.score} >= 0 AND ${table.score} <= 100`),
  ]
);

export const hints = pgTable(
  'hints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeId: uuid('challenge_id')
      .references(() => challenges.id, { onDelete: 'cascade' })
      .notNull(),
    hintLevel: smallint('hint_level').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('hints_ch_level_idx').on(table.challengeId, table.hintLevel),
    check('hints_level_check', sql`${table.hintLevel} BETWEEN 1 AND 5`),
  ]
);

export const hintUsage = pgTable(
  'hint_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeAttemptId: uuid('challenge_attempt_id')
      .references(() => challengeAttempts.id, { onDelete: 'cascade' })
      .notNull(),
    hintId: uuid('hint_id')
      .references(() => hints.id, { onDelete: 'cascade' })
      .notNull(),
    viewedAt: timestamp('viewed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('hint_usage_attempt_idx').on(table.challengeAttemptId)]
);

export const assessments = pgTable(
  'assessments',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lessonOrLabId: text('lesson_or_lab_id').notNull(),
    kind: text('kind').notNull(),
    score: integer('score').notNull(),
    passed: boolean('passed').notNull(),
    evidenceJson: jsonb('evidence_json').$type<Record<string, unknown>>().default({}).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assessments_user_idx').on(table.userId),
    index('assessments_target_idx').on(table.lessonOrLabId),
    check('assessments_score_check', sql`${table.score} BETWEEN 0 AND 100`),
  ]
);

// ============================================================================
// 9. LABORATORY NOTEBOOK DOMAIN (Document 06 Section 15)
// ============================================================================

export const laboratoryNotebooks = pgTable(
  'laboratory_notebooks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    notebookType: varchar('notebook_type', { length: 50 }).notNull().default('RESEARCH'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('lab_notebooks_owner_idx').on(table.ownerId, table.createdAt)]
);

export const notebookEntries = pgTable(
  'notebook_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    notebookId: uuid('notebook_id')
      .references(() => laboratoryNotebooks.id, { onDelete: 'cascade' })
      .notNull(),
    entryType: varchar('entry_type', { length: 50 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().default({}).notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('notebook_entries_nb_seq_idx').on(table.notebookId, table.sequenceNumber),
    check(
      'notebook_entries_type_check',
      sql`${table.entryType} IN ('OBJECTIVE', 'HYPOTHESIS', 'CODE', 'CONFIGURATION', 'OBSERVATION', 'RESULT', 'ERROR', 'DIAGNOSIS', 'CONCLUSION', 'ATTACHMENT')`
    ),
  ]
);

// ============================================================================
// 10. AUDIT & SYSTEM EVENT DOMAIN (Document 06 Section 16)
// ============================================================================

export const auditEvents = pgTable(
  'audit_events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    correlationId: text('correlation_id').notNull(),
    action: varchar('action', { length: 100 }).notNull(),
    resourceType: varchar('resource_type', { length: 100 }).notNull(),
    resourceId: text('resource_id'),
    outcome: varchar('outcome', { length: 30 }).notNull(),
    ipAddress: inet('ip_address'),
    userAgent: text('user_agent'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audit_events_user_idx').on(table.userId, table.createdAt),
    index('audit_events_corr_idx').on(table.correlationId),
  ]
);

// ============================================================================
// 11. IDEMPOTENCY & TRANSACTIONAL DOMAIN OUTBOX (Document 07 Sections 22 & 25)
// ============================================================================

export const idempotencyRecords = pgTable(
  'idempotency_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    principalKey: varchar('principal_key', { length: 120 }).notNull(),
    operation: varchar('operation', { length: 120 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    statusCode: integer('status_code').notNull(),
    responseJson: jsonb('response_json').$type<Record<string, unknown>>().default({}).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idempotency_principal_op_key_idx').on(
      table.principalKey,
      table.operation,
      table.idempotencyKey
    ),
    index('idempotency_expires_idx').on(table.expiresAt),
  ]
);

export const domainEventsOutbox = pgTable(
  'domain_events_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventType: varchar('event_type', { length: 100 }).notNull(),
    aggregateType: varchar('aggregate_type', { length: 60 }).notNull(),
    aggregateId: varchar('aggregate_id', { length: 120 }).notNull(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    correlationId: text('correlation_id').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('PUBLISHED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (table) => [
    index('domain_outbox_type_idx').on(table.eventType, table.createdAt),
    index('domain_outbox_agg_idx').on(table.aggregateType, table.aggregateId),
  ]
);

// ============================================================================
// 12. AI LEARNING ASSISTANT & KNOWLEDGE RAG DOMAIN (Document 10 Section 21)
// ============================================================================

export const assistantConversations = pgTable(
  'assistant_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    mode: varchar('mode', { length: 40 }).notNull().default('learning'),
    explanationDepth: varchar('explanation_depth', { length: 30 }).notNull().default('intermediate'),
    courseId: varchar('course_id', { length: 120 }),
    lessonId: varchar('lesson_id', { length: 120 }),
    researchProjectId: text('research_project_id').references(() => researchProjects.id, {
      onDelete: 'set null',
    }),
    title: varchar('title', { length: 200 }).notNull().default('AI Tutor Session'),
    contextSummaryJson: jsonb('context_summary_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    retentionStatus: varchar('retention_status', { length: 30 }).notNull().default('ACTIVE'),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assistant_conv_user_idx').on(table.userId, table.lastActivityAt),
    check(
      'assistant_conv_mode_check',
      sql`${table.mode} IN ('learning', 'guided_experiment', 'engineering', 'research')`
    ),
    check(
      'assistant_conv_depth_check',
      sql`${table.explanationDepth} IN ('beginner', 'intermediate', 'advanced', 'research')`
    ),
    check(
      'assistant_conv_retention_check',
      sql`${table.retentionStatus} IN ('ACTIVE', 'ARCHIVED', 'DELETED')`
    ),
  ]
);

export const assistantMessages = pgTable(
  'assistant_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .references(() => assistantConversations.id, { onDelete: 'cascade' })
      .notNull(),
    role: varchar('role', { length: 20 }).notNull(),
    content: text('content').notNull(),
    taskType: varchar('task_type', { length: 50 }),
    uncertaintySummaryJson: jsonb('uncertainty_summary_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    sourceReferencesJson: jsonb('source_references_json')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    toolCallIdsJson: jsonb('tool_call_ids_json').$type<string[]>().default([]).notNull(),
    contextSnapshotJson: jsonb('context_snapshot_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    status: varchar('status', { length: 30 }).notNull().default('COMPLETED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assistant_msg_conv_idx').on(table.conversationId, table.createdAt),
    check('assistant_msg_role_check', sql`${table.role} IN ('user', 'assistant', 'system')`),
    check('assistant_msg_status_check', sql`${table.status} IN ('COMPLETED', 'PARTIAL', 'FAILED')`),
  ]
);

export const assistantTasks = pgTable(
  'assistant_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: uuid('conversation_id').references(() => assistantConversations.id, {
      onDelete: 'set null',
    }),
    taskType: varchar('task_type', { length: 60 }).notNull(),
    mode: varchar('mode', { length: 40 }).notNull().default('learning'),
    status: varchar('status', { length: 30 }).notNull().default('QUEUED'),
    inputPayloadJson: jsonb('input_payload_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    outputPayloadJson: jsonb('output_payload_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    errorSummary: text('error_summary'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('assistant_tasks_user_idx').on(table.userId, table.createdAt),
    check(
      'assistant_tasks_status_check',
      sql`${table.status} IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED')`
    ),
  ]
);

export const assistantToolCalls = pgTable(
  'assistant_tool_calls',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    conversationId: uuid('conversation_id').references(() => assistantConversations.id, {
      onDelete: 'cascade',
    }),
    messageId: uuid('message_id'),
    toolName: varchar('tool_name', { length: 100 }).notNull(),
    toolCategory: varchar('tool_category', { length: 50 }).notNull(),
    operationType: varchar('operation_type', { length: 20 }).notNull(),
    authorized: boolean('authorized').default(false).notNull(),
    inputJson: jsonb('input_json').$type<Record<string, unknown>>().default({}).notNull(),
    outputSummaryJson: jsonb('output_summary_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    latencyMs: integer('latency_ms').default(0).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('SUCCESS'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assistant_tools_user_idx').on(table.userId, table.createdAt),
    index('assistant_tools_conv_idx').on(table.conversationId),
    check('assistant_tools_op_check', sql`${table.operationType} IN ('READ', 'WRITE')`),
    check('assistant_tools_status_check', sql`${table.status} IN ('SUCCESS', 'DENIED', 'FAILED')`),
  ]
);

export const assistantFeedback = pgTable(
  'assistant_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: uuid('conversation_id').references(() => assistantConversations.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id'),
    rating: varchar('rating', { length: 20 }).notNull(),
    category: varchar('category', { length: 60 }).notNull().default('general'),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assistant_fb_user_idx').on(table.userId, table.createdAt),
    check(
      'assistant_fb_rating_check',
      sql`${table.rating} IN ('HELPFUL', 'UNHELPFUL', 'INCORRECT')`
    ),
  ]
);

export const knowledgeDocuments = pgTable(
  'knowledge_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 200 }).notNull().unique(),
    title: varchar('title', { length: 250 }).notNull(),
    sourceType: varchar('source_type', { length: 60 }).notNull(),
    author: varchar('author', { length: 120 }).notNull().default('Neural Network Engineering Academy'),
    version: integer('version').notNull().default(1),
    verificationStatus: varchar('verification_status', { length: 30 }).notNull().default('VERIFIED'),
    curriculumCategory: varchar('curriculum_category', { length: 100 }).notNull().default('foundations'),
    relatedConceptsJson: jsonb('related_concepts_json').$type<string[]>().default([]).notNull(),
    accessLevel: varchar('access_level', { length: 30 }).notNull().default('PUBLIC'),
    contentSha256: varchar('content_sha256', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('knowledge_docs_cat_idx').on(table.curriculumCategory, table.sourceType),
    check(
      'knowledge_docs_status_check',
      sql`${table.verificationStatus} IN ('VERIFIED', 'REVIEW', 'EXTERNAL')`
    ),
    check('knowledge_docs_access_check', sql`${table.accessLevel} IN ('PUBLIC', 'AUTHENTICATED')`),
  ]
);

export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .references(() => knowledgeDocuments.id, { onDelete: 'cascade' })
      .notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    heading: varchar('heading', { length: 250 }).notNull().default(''),
    content: text('content').notNull(),
    tokenEstimate: integer('token_estimate').notNull().default(0),
    relatedConceptsJson: jsonb('related_concepts_json').$type<string[]>().default([]).notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    termFreqJson: jsonb('term_freq_json').$type<Record<string, number>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('knowledge_chunks_doc_idx').on(table.documentId, table.chunkIndex),
    index('knowledge_chunks_doc_only_idx').on(table.documentId),
  ]
);

export const assistantEvaluations = pgTable(
  'assistant_evaluations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    benchmarkCaseId: varchar('benchmark_case_id', { length: 120 }).notNull(),
    taskType: varchar('task_type', { length: 60 }).notNull(),
    technicalScore: numeric('technical_score', { precision: 6, scale: 3 }).notNull(),
    retrievalPrecision: numeric('retrieval_precision', { precision: 6, scale: 3 }).default('0').notNull(),
    safetyPassed: boolean('safety_passed').default(true).notNull(),
    unsupportedClaimDetected: boolean('unsupported_claim_detected').default(false).notNull(),
    evaluatorType: varchar('evaluator_type', { length: 40 }).notNull().default('automated_rubric'),
    notes: text('notes').notNull().default(''),
    metricsJson: jsonb('metrics_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('assistant_evals_case_idx').on(table.benchmarkCaseId, table.createdAt)]
);

export const assistantModelUsage = pgTable(
  'assistant_model_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    conversationId: uuid('conversation_id').references(() => assistantConversations.id, {
      onDelete: 'set null',
    }),
    provider: varchar('provider', { length: 60 }).notNull().default('google-genai'),
    modelName: varchar('model_name', { length: 100 }).notNull(),
    taskType: varchar('task_type', { length: 60 }).notNull(),
    latencyMs: integer('latency_ms').default(0).notNull(),
    promptChars: integer('prompt_chars').default(0).notNull(),
    responseChars: integer('response_chars').default(0).notNull(),
    status: varchar('status', { length: 30 }).notNull(),
    errorCode: varchar('error_code', { length: 60 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assistant_usage_user_idx').on(table.userId, table.createdAt),
    check('assistant_usage_status_check', sql`${table.status} IN ('SUCCESS', 'ERROR', 'TIMEOUT')`),
  ]
);

// ============================================================================
// RELATIONAL GRAPH DEFINITIONS (Drizzle Relations)
// ============================================================================

export const usersRelations = relations(users, ({ one, many }) => ({
  progress: one(learningProgress, {
    fields: [users.id],
    references: [learningProgress.userId],
  }),
  userRoles: many(userRoles),
  sessions: many(userSessions),
  experiments: many(experiments),
  executionJobs: many(executionJobs),
  artifacts: many(artifacts),
  storageObjects: many(storageObjects),
  models: many(models),
  researchProjects: many(researchProjects),
  assessments: many(assessments),
  competencies: many(learnerCompetencies),
  notebooks: many(laboratoryNotebooks),
  assistantConversations: many(assistantConversations),
}));

export const coursesRelations = relations(courses, ({ many }) => ({
  modules: many(modules),
}));

export const modulesRelations = relations(modules, ({ one, many }) => ({
  course: one(courses, {
    fields: [modules.courseId],
    references: [courses.id],
  }),
  lessons: many(lessons),
}));

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
  module: one(modules, {
    fields: [lessons.moduleId],
    references: [modules.id],
  }),
  lessonConcepts: many(lessonConcepts),
  laboratories: many(laboratories),
}));

export const conceptsRelations = relations(concepts, ({ many }) => ({
  lessonConcepts: many(lessonConcepts),
  glossaryTerms: many(glossaryTerms),
  competencies: many(learnerCompetencies),
}));

export const datasetsRelations = relations(datasets, ({ one, many }) => ({
  owner: one(users, {
    fields: [datasets.ownerUserId],
    references: [users.id],
  }),
  versions: many(datasetVersions),
  accessGrants: many(datasetAccess),
}));

export const datasetVersionsRelations = relations(datasetVersions, ({ one }) => ({
  dataset: one(datasets, {
    fields: [datasetVersions.datasetId],
    references: [datasets.id],
  }),
  storageObject: one(storageObjects, {
    fields: [datasetVersions.storageObjectId],
    references: [storageObjects.id],
  }),
}));

export const modelsRelations = relations(models, ({ one, many }) => ({
  owner: one(users, {
    fields: [models.userId],
    references: [users.id],
  }),
  versions: many(modelVersions),
}));

export const modelVersionsRelations = relations(modelVersions, ({ one, many }) => ({
  model: one(models, {
    fields: [modelVersions.modelId],
    references: [models.id],
  }),
  artifact: one(artifacts, {
    fields: [modelVersions.modelArtifactId],
    references: [artifacts.id],
  }),
  evaluations: many(modelEvaluations),
}));

export const researchProjectsRelations = relations(researchProjects, ({ one, many }) => ({
  owner: one(users, {
    fields: [researchProjects.userId],
    references: [users.id],
  }),
  members: many(researchMembers),
  questions: many(researchQuestions),
  hypotheses: many(hypotheses),
  researchExperiments: many(researchExperiments),
}));

export const hypothesesRelations = relations(hypotheses, ({ one }) => ({
  project: one(researchProjects, {
    fields: [hypotheses.projectId],
    references: [researchProjects.id],
  }),
  question: one(researchQuestions, {
    fields: [hypotheses.researchQuestionId],
    references: [researchQuestions.id],
  }),
  owner: one(users, {
    fields: [hypotheses.userId],
    references: [users.id],
  }),
}));

export const experimentsRelations = relations(experiments, ({ one, many }) => ({
  owner: one(users, {
    fields: [experiments.userId],
    references: [users.id],
  }),
  researchProject: one(researchProjects, {
    fields: [experiments.researchProjectId],
    references: [researchProjects.id],
  }),
  predictions: many(experimentPredictions),
  results: many(experimentResults),
  jobs: many(executionJobs),
  artifacts: many(artifacts),
}));

export const executionJobsRelations = relations(executionJobs, ({ one, many }) => ({
  owner: one(users, {
    fields: [executionJobs.userId],
    references: [users.id],
  }),
  experiment: one(experiments, {
    fields: [executionJobs.experimentId],
    references: [experiments.id],
  }),
  events: many(executionJobEvents),
  logs: many(executionLogs),
}));

export const artifactsRelations = relations(artifacts, ({ one }) => ({
  owner: one(users, {
    fields: [artifacts.userId],
    references: [users.id],
  }),
  storageObject: one(storageObjects, {
    fields: [artifacts.storageObjectId],
    references: [storageObjects.id],
  }),
  experiment: one(experiments, {
    fields: [artifacts.experimentId],
    references: [experiments.id],
  }),
  job: one(executionJobs, {
    fields: [artifacts.jobId],
    references: [executionJobs.jobId],
  }),
}));

export const laboratoryNotebooksRelations = relations(laboratoryNotebooks, ({ one, many }) => ({
  owner: one(users, {
    fields: [laboratoryNotebooks.ownerId],
    references: [users.id],
  }),
  entries: many(notebookEntries),
}));

export const assistantConversationsRelations = relations(assistantConversations, ({ one, many }) => ({
  user: one(users, {
    fields: [assistantConversations.userId],
    references: [users.id],
  }),
  messages: many(assistantMessages),
  toolCalls: many(assistantToolCalls),
  tasks: many(assistantTasks),
  feedback: many(assistantFeedback),
}));

export const knowledgeDocumentsRelations = relations(knowledgeDocuments, ({ many }) => ({
  chunks: many(knowledgeChunks),
}));

// ============================================================================
// 13. EXPERIMENT TRACKING & REPRODUCIBILITY DOMAIN (Document 14 Section 16)
// ============================================================================

export const experimentConfigurations = pgTable(
  'experiment_configurations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    experimentId: text('experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    schemaVersion: varchar('schema_version', { length: 32 }).notNull().default('1.4.0'),
    configHash: varchar('config_hash', { length: 64 }).notNull(),
    rawConfigJson: jsonb('raw_config_json').$type<Record<string, unknown>>().default({}).notNull(),
    resolvedConfigJson: jsonb('resolved_config_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    defaultsAppliedJson: jsonb('defaults_applied_json').$type<string[]>().default([]).notNull(),
    validationIssuesJson: jsonb('validation_issues_json')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    leakageWarningsJson: jsonb('leakage_warnings_json')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('exp_configs_exp_idx').on(table.experimentId, table.createdAt),
    index('exp_configs_hash_idx').on(table.configHash),
  ]
);

export const experimentRuns = pgTable(
  'experiment_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    experimentId: text('experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    configurationId: uuid('configuration_id')
      .references(() => experimentConfigurations.id, { onDelete: 'restrict' })
      .notNull(),
    executionJobId: text('execution_job_id').references(() => executionJobs.jobId, {
      onDelete: 'set null',
    }),
    datasetVersionId: uuid('dataset_version_id').references(() => datasetVersions.id, {
      onDelete: 'set null',
    }),
    modelVersionId: uuid('model_version_id').references(() => modelVersions.id, {
      onDelete: 'set null',
    }),
    reproducedFromRunId: uuid('reproduced_from_run_id').references(
      (): AnyPgColumn => experimentRuns.id,
      { onDelete: 'set null' }
    ),
    retryOfRunId: uuid('retry_of_run_id').references((): AnyPgColumn => experimentRuns.id, {
      onDelete: 'set null',
    }),
    baselineRunId: uuid('baseline_run_id').references((): AnyPgColumn => experimentRuns.id, {
      onDelete: 'set null',
    }),
    runNumber: integer('run_number').notNull(),
    runType: varchar('run_type', { length: 30 }).notNull().default('STANDARD'),
    retryReason: text('retry_reason'),
    status: varchar('status', { length: 30 }).notNull().default('CREATED'),
    isBaseline: boolean('is_baseline').notNull().default(false),
    isPartial: boolean('is_partial').notNull().default(false),
    hasNonFiniteMetrics: boolean('has_non_finite_metrics').notNull().default(false),
    datasetId: text('dataset_id').notNull().default('xor'),
    datasetVersionLabel: varchar('dataset_version_label', { length: 32 }).notNull().default('1.0.0'),
    executionEnvironmentLabel: varchar('execution_environment_label', { length: 120 })
      .notNull()
      .default('SERVER PYTHON WORKER'),
    environmentManifestJson: jsonb('environment_manifest_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    randomSeedsJson: jsonb('random_seeds_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    finalMetricsJson: jsonb('final_metrics_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    errorCategory: varchar('error_category', { length: 80 }),
    errorSummary: text('error_summary'),
    failureTraceback: text('failure_traceback'),
    durationMs: integer('duration_ms'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exp_runs_exp_num_idx').on(table.experimentId, table.runNumber),
    index('exp_runs_user_idx').on(table.userId, table.createdAt),
    index('exp_runs_status_idx').on(table.status, table.createdAt),
    index('exp_runs_repro_idx').on(table.reproducedFromRunId),
    check('exp_runs_num_check', sql`${table.runNumber} >= 1`),
    check(
      'exp_runs_type_check',
      sql`${table.runType} IN ('STANDARD', 'RETRY', 'REPRODUCTION', 'BASELINE')`
    ),
    check(
      'exp_runs_status_check',
      sql`${table.status} IN ('CREATED', 'QUEUED', 'SCHEDULED', 'STARTING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED')`
    ),
  ]
);

export const experimentMetrics = pgTable(
  'experiment_metrics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    metricName: varchar('metric_name', { length: 100 }).notNull(),
    metricDefinition: text('metric_definition').notNull().default(''),
    split: varchar('split', { length: 24 }).notNull().default('train'),
    step: integer('step').notNull().default(0),
    epoch: integer('epoch'),
    numericValue: doublePrecision('numeric_value'),
    rawValueText: text('raw_value_text').notNull(),
    isFinite: boolean('is_finite').notNull().default(true),
    structuredValueJson: jsonb('structured_value_json').$type<Record<string, unknown>>(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('exp_metrics_run_name_step_idx').on(table.runId, table.metricName, table.step),
    index('exp_metrics_run_split_idx').on(table.runId, table.split),
    check(
      'exp_metrics_split_check',
      sql`${table.split} IN ('train', 'validation', 'test', 'eval')`
    ),
    check('exp_metrics_step_check', sql`${table.step} >= 0`),
  ]
);

export const experimentMetricEvents = pgTable(
  'experiment_metric_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    metricName: varchar('metric_name', { length: 100 }).notNull(),
    split: varchar('split', { length: 24 }).notNull().default('train'),
    step: integer('step').notNull().default(0),
    accepted: boolean('accepted').notNull().default(true),
    rejectionReason: text('rejection_reason'),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exp_metric_events_run_idem_idx').on(table.runId, table.idempotencyKey),
    index('exp_metric_events_run_idx').on(table.runId, table.createdAt),
  ]
);

export const experimentArtifacts = pgTable(
  'experiment_artifacts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    artifactId: text('artifact_id')
      .references(() => artifacts.id, { onDelete: 'cascade' })
      .notNull(),
    artifactType: varchar('artifact_type', { length: 60 }).notNull(),
    storageRef: text('storage_ref').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
    accessPolicy: varchar('access_policy', { length: 30 }).notNull().default('PRIVATE'),
    retentionPolicy: varchar('retention_policy', { length: 40 }).notNull().default('STANDARD_90D'),
    isPartial: boolean('is_partial').notNull().default(false),
    integrityStatus: varchar('integrity_status', { length: 30 }).notNull().default('UNVERIFIED'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exp_artifacts_run_art_idx').on(table.runId, table.artifactId),
    index('exp_artifacts_run_type_idx').on(table.runId, table.artifactType),
    check('exp_artifacts_size_check', sql`${table.sizeBytes} >= 0`),
    check(
      'exp_artifacts_policy_check',
      sql`${table.accessPolicy} IN ('PRIVATE', 'PROJECT', 'PUBLIC')`
    ),
    check(
      'exp_artifacts_integrity_check',
      sql`${table.integrityStatus} IN ('UNVERIFIED', 'VERIFIED', 'CORRUPTED')`
    ),
  ]
);

export const reproducibilityManifests = pgTable(
  'reproducibility_manifests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    revisionNumber: integer('revision_number').notNull().default(1),
    manifestSchemaVersion: varchar('manifest_schema_version', { length: 32 })
      .notNull()
      .default('1.4.0'),
    correctionReason: text('correction_reason'),
    manifestSha256: varchar('manifest_sha256', { length: 64 }).notNull(),
    manifestArtifactId: text('manifest_artifact_id').references(() => artifacts.id, {
      onDelete: 'set null',
    }),
    manifestJson: jsonb('manifest_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('repro_manifests_run_rev_idx').on(table.runId, table.revisionNumber),
    check('repro_manifests_rev_check', sql`${table.revisionNumber} >= 1`),
  ]
);

export const reproducibilityAssessments = pgTable(
  'reproducibility_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    manifestId: uuid('manifest_id').references(() => reproducibilityManifests.id, {
      onDelete: 'set null',
    }),
    reproducibilityLevel: smallint('reproducibility_level').notNull().default(0),
    levelLabel: varchar('level_label', { length: 80 }).notNull(),
    dataIntegrityStatus: varchar('data_integrity_status', { length: 30 })
      .notNull()
      .default('UNVERIFIED'),
    availableInputsJson: jsonb('available_inputs_json').$type<string[]>().default([]).notNull(),
    missingInputsJson: jsonb('missing_inputs_json').$type<string[]>().default([]).notNull(),
    environmentDiffsJson: jsonb('environment_diffs_json').$type<string[]>().default([]).notNull(),
    determinismLimitationsJson: jsonb('determinism_limitations_json')
      .$type<string[]>()
      .default([])
      .notNull(),
    reproductionProcedureJson: jsonb('reproduction_procedure_json')
      .$type<string[]>()
      .default([])
      .notNull(),
    summaryNote: text('summary_note').notNull().default(''),
    assessedAt: timestamp('assessed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('repro_assess_run_idx').on(table.runId, table.assessedAt),
    check('repro_assess_level_check', sql`${table.reproducibilityLevel} BETWEEN 0 AND 4`),
    check(
      'repro_assess_integrity_check',
      sql`${table.dataIntegrityStatus} IN ('VERIFIED', 'UNVERIFIED', 'COMPROMISED')`
    ),
  ]
);

export const experimentComparisons = pgTable(
  'experiment_comparisons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    baselineRunId: uuid('baseline_run_id').references(() => experimentRuns.id, {
      onDelete: 'set null',
    }),
    comparedRunIdsJson: jsonb('compared_run_ids_json').$type<string[]>().default([]).notNull(),
    comparabilityStatus: varchar('comparability_status', { length: 30 })
      .notNull()
      .default('COMPARABLE'),
    comparabilityWarningsJson: jsonb('comparability_warnings_json')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    comparisonResultJson: jsonb('comparison_result_json')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('exp_comparisons_user_idx').on(table.userId, table.createdAt),
    check(
      'exp_comparisons_status_check',
      sql`${table.comparabilityStatus} IN ('COMPARABLE', 'CAUTION', 'INCOMPARABLE')`
    ),
  ]
);

export const experimentTags = pgTable(
  'experiment_tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    experimentId: text('experiment_id')
      .references(() => experiments.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exp_tags_exp_name_idx').on(table.experimentId, table.name),
    index('exp_tags_user_name_idx').on(table.userId, table.name),
  ]
);

export const experimentRunTags = pgTable(
  'experiment_run_tags',
  {
    runId: uuid('run_id')
      .references(() => experimentRuns.id, { onDelete: 'cascade' })
      .notNull(),
    tagId: uuid('tag_id')
      .references(() => experimentTags.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.runId, table.tagId] })]
);

export const experimentRunsRelations = relations(experimentRuns, ({ one, many }) => ({
  experiment: one(experiments, {
    fields: [experimentRuns.experimentId],
    references: [experiments.id],
  }),
  configuration: one(experimentConfigurations, {
    fields: [experimentRuns.configurationId],
    references: [experimentConfigurations.id],
  }),
  executionJob: one(executionJobs, {
    fields: [experimentRuns.executionJobId],
    references: [executionJobs.jobId],
  }),
  datasetVersion: one(datasetVersions, {
    fields: [experimentRuns.datasetVersionId],
    references: [datasetVersions.id],
  }),
  modelVersion: one(modelVersions, {
    fields: [experimentRuns.modelVersionId],
    references: [modelVersions.id],
  }),
  metrics: many(experimentMetrics),
  metricEvents: many(experimentMetricEvents),
  artifacts: many(experimentArtifacts),
  manifests: many(reproducibilityManifests),
  assessments: many(reproducibilityAssessments),
}));
