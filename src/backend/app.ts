import express from 'express';
import { correlationMiddleware } from './core/correlation.ts';
import { errorHandlerMiddleware } from './core/errors.ts';
import { createV1Router } from './api/v1/router.ts';
import { TokenVerifierFn, UserSyncFn } from '../middleware/auth.ts';
import { ExecutionJobManager } from './execution/jobManager.ts';

export function createBackendApp(options?: {
  tokenVerifier?: TokenVerifierFn;
  userSync?: UserSyncFn;
  jobManager?: ExecutionJobManager;
}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(correlationMiddleware);

  const { router: v1Router } = createV1Router(options);
  app.use('/api/v1', v1Router);

  // Backwards-compatible unversioned aliases & container health probes delegating to v1 handlers
  app.get('/health/live', (req, res, next) => {
    req.url = '/health/live';
    v1Router(req, res, next);
  });
  app.get('/health/ready', (req, res, next) => {
    req.url = '/health/ready';
    v1Router(req, res, next);
  });
  app.get('/api/health', (req, res, next) => {
    req.url = '/health';
    v1Router(req, res, next);
  });
  app.get('/api/health/live', (req, res, next) => {
    req.url = '/health/live';
    v1Router(req, res, next);
  });
  app.get('/api/health/ready', (req, res, next) => {
    req.url = '/health/ready';
    v1Router(req, res, next);
  });
  app.get('/api/python/capabilities', (req, res, next) => {
    req.url = '/executions/capabilities';
    v1Router(req, res, next);
  });
  app.get('/api/python/jobs', (req, res, next) => {
    req.url = '/executions';
    v1Router(req, res, next);
  });
  app.get('/api/python/jobs/:jobId', (req, res, next) => {
    req.url = `/executions/${encodeURIComponent(String(req.params.jobId))}`;
    v1Router(req, res, next);
  });
  app.post('/api/python/jobs/:jobId/cancel', (req, res, next) => {
    req.url = `/executions/${encodeURIComponent(String(req.params.jobId))}/cancel`;
    v1Router(req, res, next);
  });
  app.post('/api/python/execute', (req, res, next) => {
    req.url = '/executions';
    v1Router(req, res, next);
  });
  app.post('/api/python/train', (req, res, next) => {
    req.url = '/executions/train';
    v1Router(req, res, next);
  });
  app.post('/api/assistant', (req, res, next) => {
    req.url = '/assistant';
    v1Router(req, res, next);
  });

  app.use(errorHandlerMiddleware);
  return app;
}
