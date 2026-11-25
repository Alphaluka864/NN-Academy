export function generateOpenApiSpec(options?: { includeAdmin?: boolean }) {
  const includeAdmin = options?.includeAdmin ?? false;

  const paths: Record<string, Record<string, unknown>> = {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API health check',
        responses: {
          '200': { description: 'Healthy service response' },
        },
      },
    },
    '/health/live': {
      get: {
        tags: ['Operations'],
        summary: 'Liveness probe confirming process responsiveness without failing on optional downstream outages',
        responses: {
          '200': { description: 'Process is alive' },
        },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Operations'],
        summary: 'Readiness and dependency health probe checking PostgreSQL, Object Storage, Execution Worker, AI Provider, and Queue status',
        responses: {
          '200': { description: 'Service ready to serve traffic (READY or DEGRADED_OPTIONAL)' },
          '503': { description: 'Critical dependency outage or invalid production configuration (NOT_READY)' },
        },
      },
    },
    '/auth/session': {
      get: {
        tags: ['Auth'],
        summary: 'Validate current session and return user identity',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Authenticated user session' },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated profile and preferences',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'User profile envelope' } },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke current Bearer session token',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Session revoked' } },
      },
    },
    '/auth/sessions': {
      get: {
        tags: ['Auth'],
        summary: 'List active and historical sessions for current user',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Session list' } },
      },
    },
    '/auth/sessions/{sessionId}': {
      delete: {
        tags: ['Auth'],
        summary: 'Revoke a specific session belonging to current user',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Session revoked' } },
      },
    },
    '/users/me': {
      get: {
        tags: ['Users'],
        summary: 'Get current user profile',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'User profile' } },
      },
      patch: {
        tags: ['Users'],
        summary: 'Update safe user profile fields (displayName, username, preferences)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Updated profile' },
          '403': { description: 'Role or status self-escalation rejected' },
        },
      },
    },
    '/users/me/preferences': {
      get: {
        tags: ['Users'],
        summary: 'Get user learning preferences',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Preferences payload' } },
      },
      patch: {
        tags: ['Users'],
        summary: 'Update user learning preferences',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Updated preferences' } },
      },
    },
    '/users/me/competencies': {
      get: {
        tags: ['Users'],
        summary: 'Get learner competency states',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Competency records' } },
      },
    },
    '/courses': {
      get: {
        tags: ['Learning'],
        summary: 'List curriculum courses with pagination',
        responses: { '200': { description: 'Course collection' } },
      },
    },
    '/courses/{courseId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get course detail and module count',
        parameters: [{ name: 'courseId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Course detail' } },
      },
    },
    '/courses/{courseId}/modules': {
      get: {
        tags: ['Learning'],
        summary: 'List modules belonging to a course',
        parameters: [{ name: 'courseId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Module list' } },
      },
    },
    '/modules/{moduleId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get module details',
        parameters: [{ name: 'moduleId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Module record' } },
      },
    },
    '/modules/{moduleId}/lessons': {
      get: {
        tags: ['Learning'],
        summary: 'List lessons in a module',
        parameters: [{ name: 'moduleId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Lesson list' } },
      },
    },
    '/lessons/{lessonId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get full structured lesson content',
        parameters: [{ name: 'lessonId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Lesson details' } },
      },
    },
    '/lessons/{lessonId}/concepts': {
      get: {
        tags: ['Learning'],
        summary: 'List concepts linked to a lesson',
        parameters: [{ name: 'lessonId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Linked concepts' } },
      },
    },
    '/concepts/{conceptId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get concept definition, prerequisites, and glossary notes',
        parameters: [{ name: 'conceptId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Concept detail' } },
      },
    },
    '/glossary': {
      get: {
        tags: ['Learning'],
        summary: 'Search glossary terms (?q=)',
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
        responses: { '200': { description: 'Matching glossary terms' } },
      },
    },
    '/glossary/{termId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get a glossary term entry',
        parameters: [{ name: 'termId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Glossary entry' } },
      },
    },
    '/learning/progress': {
      get: {
        tags: ['Learning'],
        summary: 'Get learner curriculum progress snapshot',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Progress envelope' } },
      },
    },
    '/learning/progress/lessons': {
      get: {
        tags: ['Learning'],
        summary: 'List per-lesson progress records',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Lesson progress collection' } },
      },
    },
    '/learning/progress/lessons/{lessonId}': {
      put: {
        tags: ['Learning'],
        summary: 'Update status for a specific lesson',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'lessonId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated lesson progress' } },
      },
    },
    '/learning/competencies': {
      get: {
        tags: ['Learning'],
        summary: 'Get all learner concept mastery states',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Competencies list' } },
      },
    },
    '/learning/competencies/{competencyId}': {
      get: {
        tags: ['Learning'],
        summary: 'Get evidence trail for a concept competency',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'competencyId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Competency and evidence' } },
      },
    },
    '/learning/recommendations': {
      get: {
        tags: ['Learning'],
        summary: 'Get active adaptive learning recommendations',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Recommendations list' } },
      },
    },
    '/laboratories': {
      get: {
        tags: ['Laboratories'],
        summary: 'List all interactive laboratories',
        responses: { '200': { description: 'Laboratories catalog' } },
      },
    },
    '/laboratories/{labId}': {
      get: {
        tags: ['Laboratories'],
        summary: 'Get laboratory metadata and progressive modes',
        parameters: [{ name: 'labId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Laboratory detail' } },
      },
    },
    '/laboratories/{labId}/experiments': {
      get: {
        tags: ['Laboratories'],
        summary: 'List experiment definitions/records scoped to a laboratory',
        parameters: [{ name: 'labId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Laboratory experiments' } },
      },
    },
    '/laboratories/{labId}/sessions': {
      post: {
        tags: ['Laboratories'],
        summary: 'Start a new laboratory session',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'labId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Laboratory session created' } },
      },
    },
    '/laboratory-sessions/{sessionId}': {
      get: {
        tags: ['Laboratories'],
        summary: 'Get laboratory session state',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Session state' } },
      },
      patch: {
        tags: ['Laboratories'],
        summary: 'Update laboratory session mode or state',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated session' } },
      },
    },
    '/laboratory-sessions/{sessionId}/complete': {
      post: {
        tags: ['Laboratories'],
        summary: 'Complete a laboratory session',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Session completed' } },
      },
    },
    '/simulations/forward-pass': {
      post: {
        tags: ['Simulations'],
        summary: 'Authoritative step-by-step neural forward pass computation',
        responses: {
          '200': { description: 'Computed forward pass tensors and activations' },
          '422': { $ref: '#/components/responses/SemanticValidationError' },
        },
      },
    },
    '/simulations/compare-python': {
      post: {
        tags: ['Simulations'],
        summary: 'Cross-runtime comparison between browser IEEE-754 float64 simulation and isolated Python worker',
        responses: {
          '200': { description: 'Cross-runtime tolerance report with maxAbsDiff and maxRelDiff' },
          '422': { $ref: '#/components/responses/SemanticValidationError' },
        },
      },
    },
    '/simulations/verify': {
      post: {
        tags: ['Simulations'],
        summary: 'Verify simulation prediction against numerical solver',
        responses: { '200': { description: 'Verification outcome' } },
      },
    },
    '/experiments': {
      get: {
        tags: ['Experiments'],
        summary: 'List experiments owned by authenticated user',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Experiments list' } },
      },
      post: {
        tags: ['Experiments'],
        summary: 'Create reproducible experiment record',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Created experiment' } },
      },
    },
    '/experiments/{id}': {
      get: {
        tags: ['Experiments'],
        summary: 'Get experiment details and version',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Experiment detail' } },
      },
      patch: {
        tags: ['Experiments'],
        summary: 'Update experiment with optional If-Match optimistic concurrency check',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'If-Match', in: 'header', required: false, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Updated experiment' },
          '412': { description: 'Optimistic concurrency version conflict' },
        },
      },
      delete: {
        tags: ['Experiments'],
        summary: 'Delete an experiment',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/experiments/{id}/duplicate': {
      post: {
        tags: ['Experiments'],
        summary: 'Clone an existing experiment into a new DRAFT experiment',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Cloned experiment' } },
      },
    },
    '/execution-runtimes': {
      get: {
        tags: ['Execution'],
        summary: 'List approved execution runtime profiles, host capabilities, job types, and isolation controls',
        responses: { '200': { description: 'Approved runtime profiles and verified host capability matrix' } },
      },
    },
    '/execution-workers': {
      get: {
        tags: ['Execution'],
        summary: 'Inspect worker pool concurrency, active jobs, and per-principal execution quota usage',
        responses: { '200': { description: 'Worker pool and quota telemetry' } },
      },
    },
    '/execution-jobs': {
      get: {
        tags: ['Execution'],
        summary: 'List execution jobs with allowlisted sorting, status filter, and cursor pagination',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
          { name: 'cursor', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['submitted_at', '-submitted_at', 'state', '-state', 'duration_ms', '-duration_ms'] } },
        ],
        responses: { '200': { description: 'Paginated execution jobs' } },
      },
      post: {
        tags: ['Execution'],
        summary: 'Submit asynchronous isolated Python execution job with runtime profile governance and optional dataset mount (returns 202 Accepted)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string' } },
        ],
        responses: {
          '202': { description: 'Execution job accepted and queued' },
          '403': { description: 'Unauthorized dataset mount or GPU role requirement rejected' },
          '409': { description: 'Idempotency-Key reused with different request payload' },
          '422': { $ref: '#/components/responses/SemanticValidationError' },
          '429': { description: 'Concurrent execution quota exceeded' },
        },
      },
    },
    '/execution-jobs/{jobId}': {
      get: {
        tags: ['Execution'],
        summary: 'Get asynchronous job status',
        parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Execution job status' } },
      },
    },
    '/execution-jobs/{jobId}/cancel': {
      post: {
        tags: ['Execution'],
        summary: 'Cancel queued or running execution job',
        parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Cancellation initiated' } },
      },
    },
    '/execution-jobs/{jobId}/events': {
      get: {
        tags: ['Execution'],
        summary: 'Stream real-time Server-Sent Events (SSE) for an execution job with Last-Event-ID replay',
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'Last-Event-ID', in: 'header', required: false, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'SSE event stream (text/event-stream) or JSON snapshot (?format=json)' } },
      },
    },
    '/execution-jobs/{jobId}/logs': {
      get: {
        tags: ['Execution'],
        summary: 'Get persisted stdout/stderr execution logs',
        parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Execution logs' } },
      },
    },
    '/execution-jobs/{jobId}/artifacts': {
      get: {
        tags: ['Execution'],
        summary: 'List artifacts produced by an execution job',
        parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Artifact list' } },
      },
    },
    '/execution-jobs/{jobId}/results': {
      get: {
        tags: ['Execution'],
        summary: 'Get execution job output payload, logs, and artifacts',
        parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Execution result bundle' } },
      },
    },
    '/artifacts/upload-requests': {
      post: {
        tags: ['Artifacts'],
        summary: 'Request a short-lived signed upload token (Step 1 of 2-step artifact upload)',
        security: [{ bearerAuth: [] }],
        responses: {
          '201': { description: 'Upload token issued' },
          '413': { description: 'Declared file size exceeds policy limit' },
          '415': { description: 'Unsupported media type' },
        },
      },
    },
    '/artifacts/upload-staging/{uploadToken}': {
      put: {
        tags: ['Artifacts'],
        summary: 'Upload raw artifact bytes using signed scoped upload token (Step 2a)',
        parameters: [{ name: 'uploadToken', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Staged bytes stored' } },
      },
    },
    '/artifacts/{id}/complete-upload': {
      post: {
        tags: ['Artifacts'],
        summary: 'Verify uploaded content and finalize artifact record (Step 2b)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Artifact verified and finalized' },
          '422': { $ref: '#/components/responses/SemanticValidationError' },
        },
      },
    },
    '/artifacts/{id}': {
      get: {
        tags: ['Artifacts'],
        summary: 'Get artifact metadata',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Artifact metadata' } },
      },
      delete: {
        tags: ['Artifacts'],
        summary: 'Delete an unreferenced artifact',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/datasets': {
      get: {
        tags: ['Datasets'],
        summary: 'List accessible datasets',
        responses: { '200': { description: 'Datasets list' } },
      },
      post: {
        tags: ['Datasets'],
        summary: 'Create a versioned dataset',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Dataset created' } },
      },
    },
    '/datasets/{id}': {
      get: {
        tags: ['Datasets'],
        summary: 'Get dataset details',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Dataset detail' } },
      },
      patch: {
        tags: ['Datasets'],
        summary: 'Update dataset metadata',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated dataset' } },
      },
    },
    '/dataset-versions/{versionId}': {
      get: {
        tags: ['Datasets'],
        summary: 'Get immutable dataset version details',
        parameters: [{ name: 'versionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Dataset version detail' } },
      },
    },
    '/dataset-versions/{versionId}/validate': {
      post: {
        tags: ['Datasets'],
        summary: 'Validate dataset version SHA-256 checksum and schema integrity',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'versionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Validation report' } },
      },
    },
    '/dataset-versions/{versionId}/statistics': {
      get: {
        tags: ['Datasets'],
        summary: 'Get dataset version statistical summary',
        parameters: [{ name: 'versionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Statistics summary' } },
      },
    },
    '/models/{id}': {
      get: {
        tags: ['Models'],
        summary: 'Get registered model metadata',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Model record' } },
      },
    },
    '/model-versions/{versionId}': {
      get: {
        tags: ['Models'],
        summary: 'Get immutable model version record',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'versionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Model version' } },
      },
    },
    '/model-evaluations/{evaluationId}': {
      get: {
        tags: ['Models'],
        summary: 'Get model evaluation report',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'evaluationId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Model evaluation' } },
      },
    },
    '/challenges': {
      get: {
        tags: ['Assessments'],
        summary: 'List engineering challenges',
        responses: { '200': { description: 'Challenges catalog' } },
      },
    },
    '/challenges/{id}': {
      get: {
        tags: ['Assessments'],
        summary: 'Get challenge specification',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Challenge details' } },
      },
    },
    '/challenge-attempts/{attemptId}/hints': {
      post: {
        tags: ['Assessments'],
        summary: 'Unlock progressive hint level for an active attempt',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'attemptId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Hint unlocked' } },
      },
    },
    '/research/projects/{id}': {
      get: {
        tags: ['Research'],
        summary: 'Get research project detail',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Research project' } },
      },
      patch: {
        tags: ['Research'],
        summary: 'Update research project status or summary',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated research project' } },
      },
    },
    '/notebooks/{id}': {
      get: {
        tags: ['Notebooks'],
        summary: 'Get laboratory notebook detail',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Notebook detail' } },
      },
      patch: {
        tags: ['Notebooks'],
        summary: 'Update laboratory notebook metadata',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated notebook' } },
      },
    },
    '/assistant': {
      post: {
        tags: ['Assistant'],
        summary: 'Single-turn contextual AI tutor reply grounded in RAG, context assembly, and response validation',
        responses: { '200': { description: 'Tutor response with source references and uncertainty summary' } },
      },
    },
    '/assistant/conversations': {
      post: {
        tags: ['Assistant'],
        summary: 'Create a persistent AI tutor conversation with operating mode and depth',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Conversation created' } },
      },
      get: {
        tags: ['Assistant'],
        summary: 'List tutor conversations belonging to the current learner',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Conversation list' } },
      },
    },
    '/assistant/conversations/{id}': {
      get: {
        tags: ['Assistant'],
        summary: 'Retrieve conversation metadata and message history (ownership checked)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Conversation detail' }, '403': { description: 'Forbidden' } },
      },
    },
    '/assistant/conversations/{id}/messages': {
      post: {
        tags: ['Assistant'],
        summary: 'Submit a learner message into a grounded tutoring workflow',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Grounded assistant reply persisted' } },
      },
      get: {
        tags: ['Assistant'],
        summary: 'Retrieve messages in a conversation',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Message history' } },
      },
    },
    '/assistant/feedback': {
      post: {
        tags: ['Assistant'],
        summary: 'Record learner feedback on tutor helpfulness or factual accuracy',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Feedback persisted' } },
      },
    },
    '/assistant/recommendations': {
      get: {
        tags: ['Assistant'],
        summary: 'Compute transparent adaptive learning recommendations from demonstrated competencies',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Adaptive recommendations' } },
      },
    },
    '/assistant/tasks': {
      post: {
        tags: ['Assistant'],
        summary: 'Execute a structured AI tutoring task (progressive_hint, problem_decomposition, math_verify, retrieval_check, adaptive_recommendations, evaluation_benchmark)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Structured task result' } },
      },
    },
    '/assistant/tasks/{id}': {
      get: {
        tags: ['Assistant'],
        summary: 'Retrieve structured AI task status and output',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Task record' } },
      },
    },
    '/assistant/knowledge/search': {
      get: {
        tags: ['Assistant'],
        summary: 'Query Academy curriculum and architecture RAG knowledge base',
        parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Ranked knowledge source references' } },
      },
    },
    '/assistant/tools': {
      get: {
        tags: ['Assistant'],
        summary: 'List controlled AI Tutor tools and read/write authorization metadata',
        responses: { '200': { description: 'Supported tools registry metadata' } },
      },
    },
    '/assistant/tools/invoke': {
      post: {
        tags: ['Assistant'],
        summary: 'Invoke an authorized Academy tool through the Controlled Tool Gateway',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Audited tool execution result' }, '403': { description: 'Unauthorized or unsafe tool rejected' } },
      },
    },
    '/assistant/usage': {
      get: {
        tags: ['Assistant'],
        summary: 'Retrieve current learner 24-hour AI tutor usage and remaining budget',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Daily usage and budget limits' } },
      },
    },
    '/experiments/tags': {
      get: {
        tags: ['Experiments'],
        summary: 'List experiment tags owned by the current learner',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Tag names list' } },
      },
    },
    '/experiments/{experimentId}/tags': {
      post: {
        tags: ['Experiments'],
        summary: 'Attach tags to an experiment or specific run',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'experimentId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Tags assigned' } },
      },
    },
    '/experiments/{experimentId}/runs': {
      post: {
        tags: ['Experiments'],
        summary: 'Create an immutable experiment run with frozen config snapshot and initial reproducibility manifest',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'experimentId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Experiment run detail' } },
      },
      get: {
        tags: ['Experiments'],
        summary: 'List runs belonging to an experiment',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'experimentId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Experiment runs list' } },
      },
    },
    '/runs/{runId}': {
      get: {
        tags: ['Experiments'],
        summary: 'Get complete run detail including frozen configuration, metrics, artifacts, and reproducibility manifest',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Run detail' } },
      },
    },
    '/runs/{runId}/cancel': {
      post: {
        tags: ['Experiments'],
        summary: 'Cancel an active run while preserving partial results and checkpoints',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Run cancelled' } },
      },
    },
    '/runs/{runId}/retry': {
      post: {
        tags: ['Experiments'],
        summary: 'Create a new retry run linked to a prior run without overwriting original failure state',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Retry run created' } },
      },
    },
    '/runs/{runId}/metrics': {
      post: {
        tags: ['Experiments'],
        summary: 'Log idempotent metric events with explicit NaN/Infinity instability tracking',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Metrics batch processed' } },
      },
      get: {
        tags: ['Experiments'],
        summary: 'Retrieve time-series metric records for a run',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Metrics series' } },
      },
    },
    '/runs/{runId}/metrics/{metricName}': {
      get: {
        tags: ['Experiments'],
        summary: 'Retrieve metric time-series for a single named metric',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'runId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'metricName', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Filtered metric series' } },
      },
    },
    '/runs/{runId}/artifacts': {
      get: {
        tags: ['Artifacts'],
        summary: 'List artifacts linked to an experiment run',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Run artifacts' } },
      },
      post: {
        tags: ['Artifacts'],
        summary: 'Attach or store a private run artifact with SHA-256 digest',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Run artifact linked' } },
      },
    },
    '/artifacts/{id}/verify': {
      post: {
        tags: ['Artifacts'],
        summary: 'Verify stored artifact SHA-256 integrity against object storage and detect tampering',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Verification report' } },
      },
    },
    '/experiment-comparisons': {
      post: {
        tags: ['Experiments'],
        summary: 'Create a side-by-side run comparison with §13.3 comparability validation warnings',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Comparison report' } },
      },
    },
    '/experiment-comparisons/{comparisonId}': {
      get: {
        tags: ['Experiments'],
        summary: 'Retrieve a saved experiment comparison report',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'comparisonId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Comparison report' } },
      },
    },
    '/runs/{runId}/reproducibility': {
      get: {
        tags: ['Experiments'],
        summary: 'Inspect versioned reproducibility manifest revisions and 5-level evidence assessment',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Reproducibility report' } },
      },
    },
    '/runs/{runId}/reproducibility/revise': {
      post: {
        tags: ['Experiments'],
        summary: 'Create an audited manifest revision with mandatory correctionReason',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'New manifest revision created' } },
      },
    },
    '/runs/{runId}/reproduction-attempts': {
      post: {
        tags: ['Experiments'],
        summary: 'Execute a separate reproduction run and evaluate numerical tolerance against parent run',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Reproduction attempt report' } },
      },
    },
    '/reproduction-attempts/{attemptId}': {
      get: {
        tags: ['Experiments'],
        summary: 'Retrieve numerical tolerance evaluation for a reproduction attempt',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'attemptId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Reproduction attempt detail' } },
      },
    },
    '/quality/strategy': {
      get: {
        tags: ['Quality Assurance'],
        summary: 'Retrieve Document 15 risk matrix, requirement traceability, residual risks, CI gates, and rollback plan',
        responses: { '200': { description: 'Quality assurance governance overview' } },
      },
    },
    '/quality/readiness': {
      get: {
        tags: ['Quality Assurance'],
        summary: 'Evaluate live 6-pillar release readiness and independent mathematical reference checks',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Release readiness report' } },
      },
    },
    '/quality/verify': {
      post: {
        tags: ['Quality Assurance'],
        summary: 'Execute audited live quality gate verification including RAG retrieval benchmark (instructor/admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Audited quality verification dossier' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    },
    '/operations/architecture': {
      get: {
        tags: ['Operations'],
        summary: 'Retrieve Document 16 environment matrix, scaling stages, RPO/RTO recovery checklist, alert rules, and runbooks',
        responses: { '200': { description: 'Deployment and reliability architecture overview' } },
      },
    },
    '/delivery/plan': {
      get: {
        tags: ['Delivery Governance'],
        summary: 'Retrieve Document 17 workstreams A-G, milestones M0-M10 DAG, sprints 0-15, outcome-based backlog, DoD, risks, and post-MVP roadmap',
        responses: { '200': { description: 'Delivery plan and sprint governance overview' } },
      },
    },
    '/delivery/readiness': {
      get: {
        tags: ['Delivery Governance'],
        summary: 'Evaluate live M0-M10 milestone statuses derived from DB, object storage, math, curriculum DAG, and Python worker probes',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Live delivery milestone readiness report' },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/standards/overview': {
      get: {
        tags: ['Engineering Standards'],
        summary: 'Retrieve Document 18 repository directory ownership, boundary rules, naming conventions, Git workflow, AI agent governance, 14-point DoD, and phases',
        responses: { '200': { description: 'Document 18 engineering standards overview' } },
      },
    },
    '/environment/runbook': {
      get: {
        tags: ['Environment Setup'],
        summary: 'Retrieve Document 19 machine requirements, service catalog, troubleshooting runbook, staging pipeline, production checklist, and 12 acceptance criteria',
        responses: { '200': { description: 'Document 19 development setup and deployment runbook overview' } },
      },
    },
    '/environment/status': {
      get: {
        tags: ['Environment Setup'],
        summary: 'Evaluate live host binaries, PostgreSQL, Redis/TLS queue mode, Object Storage SHA-256 round-trip, Python/PyTorch worker capabilities, and Milestones A-F',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Live development environment status report' },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/governance/overview': {
      get: {
        tags: ['Product Governance'],
        summary: 'Retrieve Document 20 governance principles, release channels, 10 acceptance gates, architecture stages/triggers, debt register, compatibility rules, and 12 final rules',
        responses: { '200': { description: 'Document 20 product governance & evolution strategy overview' } },
      },
    },
    '/governance/status': {
      get: {
        tags: ['Product Governance'],
        summary: 'Evaluate live 10 release acceptance gates, measured architecture evolution triggers, and aggregate database success metrics',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Live product governance & release readiness report' },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/governance/evaluate-feature': {
      post: {
        tags: ['Product Governance'],
        summary: 'Score a proposed feature against the 9 evaluation questions and 6 mandatory rejection criteria',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Feature proposal evaluation scorecard' },
          '401': { $ref: '#/components/responses/Unauthorized' },
          '422': { description: 'Validation error' },
        },
      },
    },
  };

  if (includeAdmin) {
    paths['/standards/audit'] = {
      post: {
        tags: ['Engineering Standards'],
        summary: 'Execute audited live source boundary, TypeScript hygiene, secret exclusion, and workflow file verification across src/ (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Repository standards audit report' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/environment/verify'] = {
      post: {
        tags: ['Environment Setup'],
        summary: 'Execute audited 5-step environment preflight verification across repo config, PostgreSQL, Object Storage, Python worker, and math suite (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Audited environment preflight verification report' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/governance/release-verify'] = {
      post: {
        tags: ['Product Governance'],
        summary: 'Execute audited release channel promotion check across all 10 Release Acceptance Gates (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Audited release acceptance gate verification report' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/delivery/verify-loop'] = {
      post: {
        tags: ['Delivery Governance'],
        summary: 'Execute audited end-to-end Core Learning & Engineering Loop vertical-slice verification (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Core MVP loop verification report' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/operations/telemetry'] = {
      get: {
        tags: ['Operations'],
        summary: 'Live SLIs, SLO error budgets, dependency health, latency percentiles, alerts, and cost drivers (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Live operational telemetry snapshot' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/operations/smoke-check'] = {
      post: {
        tags: ['Operations'],
        summary: 'Execute audited post-deployment smoke suite verifying DB, object storage, simulation, Python worker, and curriculum DAG (Instructor/Admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Smoke check verification report' },
          '403': { description: 'Forbidden for learner role' },
        },
      },
    };
    paths['/admin/users'] = {
      get: {
        tags: ['Admin'],
        summary: 'List platform user accounts (Admin only)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'User directory' } },
      },
    };
    paths['/admin/users/{userId}/status'] = {
      patch: {
        tags: ['Admin'],
        summary: 'Update account status (ACTIVE, SUSPENDED, DISABLED)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'userId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Updated user account status' } },
      },
    };
    paths['/admin/execution-jobs'] = {
      get: {
        tags: ['Admin'],
        summary: 'List all platform execution jobs across users',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Platform job queue' } },
      },
    };
    paths['/admin/system/health'] = {
      get: {
        tags: ['Admin'],
        summary: 'Detailed system diagnostics, DB connectivity, and worker capacity',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'System health diagnostics' } },
      },
    };
    paths['/admin/audit-events'] = {
      get: {
        tags: ['Admin'],
        summary: 'Read recent security and system audit events',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Audit events log' } },
      },
    };
    paths['/admin/worker-status'] = {
      get: {
        tags: ['Admin'],
        summary: 'Inspect isolated Python worker capacity and queue state',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Worker telemetry' } },
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Neural Network Engineering Academy API',
      version: '1.0.0',
      description:
        'Contract-first modular monolith API for neural network curriculum, computational forward-pass verification, asynchronous Python execution with SSE, experiment reproducibility, and versioned datasets/models.',
    },
    servers: [{ url: '/api/v1', description: 'Primary Version 1 API Base Path' }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      responses: {
        Unauthorized: {
          description: 'Missing, invalid, or revoked Bearer authentication token',
        },
        SemanticValidationError: {
          description: 'Syntactically valid request violated domain or tensor constraints',
        },
      },
    },
  };
}
