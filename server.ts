import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { fileURLToPath } from 'url';
import { createBackendApp } from './src/backend/app.ts';
import { observability } from './src/backend/core/observability.ts';
import { validateRuntimeEnvironment } from './src/backend/core/runtimeConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const envReport = validateRuntimeEnvironment();
  observability.logStructured(
    envReport.valid ? 'info' : 'error',
    'server.startup_config_validated',
    {
      environment: envReport.environment,
      valid: envReport.valid,
      missingCritical: envReport.missingCritical,
      warningsCount: envReport.warnings.length,
    },
    true
  );

  if (envReport.environment === 'production' && !envReport.valid) {
    throw new Error(
      `Startup aborted: missing critical production configuration (${envReport.missingCritical.join(', ')}).`
    );
  }

  const app = createBackendApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    observability.logStructured(
      'info',
      'server.listening',
      { port: PORT, environment: envReport.environment },
      true
    );
  });

  const handleShutdown = (signal: NodeJS.Signals) => {
    observability.logStructured('warn', 'server.shutdown_initiated', { signal }, true);
    const forceExitTimer = setTimeout(() => {
      observability.logStructured('error', 'server.shutdown_timeout_forced', { signal }, true);
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    httpServer.close(() => {
      clearTimeout(forceExitTimer);
      observability.logStructured('info', 'server.shutdown_complete', { signal }, true);
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
