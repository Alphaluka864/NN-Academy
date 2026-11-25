import path from 'path';
import {
  DeploymentEnvironmentName,
  EnvironmentConfigCheckItem,
  RuntimeEnvironmentValidationReport,
} from '../../types/academy.ts';

export function resolveDeploymentEnvironment(
  env: NodeJS.ProcessEnv = process.env
): DeploymentEnvironmentName {
  const raw = (env.APP_ENV || env.NODE_ENV || 'development').toLowerCase().trim();
  if (raw === 'production' || raw === 'prod') return 'production';
  if (raw === 'staging' || raw === 'stage') return 'staging';
  if (raw === 'test' || raw === 'testing' || raw === 'ci') return 'testing';
  return 'development';
}

function isPlaceholderSecret(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return (
    trimmed === 'MY_GEMINI_API_KEY' ||
    trimmed === 'MY_APP_URL' ||
    trimmed.startsWith('changeme') ||
    trimmed.startsWith('placeholder')
  );
}

/**
 * Document 16 §7.3 Startup Configuration & Secret Validation.
 * Never embeds or returns raw secrets — emits booleans and redacted diagnostics only.
 */
export function validateRuntimeEnvironment(
  env: NodeJS.ProcessEnv = process.env
): RuntimeEnvironmentValidationReport {
  const environment = resolveDeploymentEnvironment(env);
  const isStrictProd = environment === 'production';

  const portNum = Number(env.PORT || 3000);
  const portValid = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535;
  const sqlConfigured = Boolean(env.SQL_HOST && env.SQL_USER && env.SQL_DB_NAME);
  const sqlPasswordValid = Boolean(env.SQL_PASSWORD && env.SQL_PASSWORD.trim().length > 0);
  const geminiConfigured = !isPlaceholderSecret(env.GEMINI_API_KEY);
  const workerConcurrency = Number(env.EXECUTION_WORKER_CONCURRENCY || 3);
  const workerConcurrencyValid =
    Number.isInteger(workerConcurrency) && workerConcurrency >= 1 && workerConcurrency <= 32;
  const jobTimeoutSec = Number(env.EXECUTION_JOB_TIMEOUT_SECONDS || 10);
  const jobTimeoutValid =
    Number.isFinite(jobTimeoutSec) && jobTimeoutSec >= 1 && jobTimeoutSec <= 120;
  const objectStoreDir = env.OBJECT_STORE_DIR
    ? path.resolve(env.OBJECT_STORE_DIR)
    : path.resolve(process.cwd(), '.nna-object-store');

  const checks: EnvironmentConfigCheckItem[] = [
    {
      key: 'APP_ENV / NODE_ENV',
      requiredInProduction: true,
      configured: true,
      safePreview: environment,
      issue: null,
    },
    {
      key: 'PORT',
      requiredInProduction: true,
      configured: portValid,
      safePreview: portValid ? String(portNum) : 'invalid',
      issue: portValid ? null : 'PORT must be an integer between 1 and 65535.',
    },
    {
      key: 'SQL_HOST / SQL_USER / SQL_DB_NAME',
      requiredInProduction: true,
      configured: sqlConfigured,
      safePreview: sqlConfigured ? `configured (${String(env.SQL_DB_NAME)})` : 'not configured',
      issue: sqlConfigured
        ? null
        : 'PostgreSQL connection variables missing; falling back to volatile in-memory storage where supported.',
    },
    {
      key: 'SQL_PASSWORD',
      requiredInProduction: true,
      configured: sqlPasswordValid,
      safePreview: sqlPasswordValid ? '[REDACTED:SET]' : 'unset',
      issue: sqlPasswordValid ? null : 'SQL_PASSWORD is unset.',
    },
    {
      key: 'GEMINI_API_KEY',
      requiredInProduction: false,
      configured: geminiConfigured,
      safePreview: geminiConfigured ? '[REDACTED:SET]' : 'unset/placeholder',
      issue: geminiConfigured
        ? null
        : 'AI assistant falls back to deterministic local grounded guidance when GEMINI_API_KEY is unset.',
    },
    {
      key: 'OBJECT_STORE_DIR',
      requiredInProduction: true,
      configured: Boolean(objectStoreDir),
      safePreview: path.basename(objectStoreDir) || '.nna-object-store',
      issue: null,
    },
    {
      key: 'EXECUTION_WORKER_CONCURRENCY',
      requiredInProduction: true,
      configured: workerConcurrencyValid,
      safePreview: String(workerConcurrency),
      issue: workerConcurrencyValid ? null : 'EXECUTION_WORKER_CONCURRENCY must be an integer 1..32.',
    },
    {
      key: 'EXECUTION_JOB_TIMEOUT_SECONDS',
      requiredInProduction: true,
      configured: jobTimeoutValid,
      safePreview: `${jobTimeoutSec}s`,
      issue: jobTimeoutValid ? null : 'EXECUTION_JOB_TIMEOUT_SECONDS must be between 1 and 120.',
    },
  ];

  const missingCritical: string[] = [];
  const warnings: string[] = [];

  for (const chk of checks) {
    if (!chk.configured || chk.issue) {
      if (isStrictProd && chk.requiredInProduction) {
        missingCritical.push(chk.key);
      } else if (chk.issue) {
        warnings.push(`${chk.key}: ${chk.issue}`);
      }
    }
  }

  return {
    environment,
    valid: missingCritical.length === 0 && portValid && workerConcurrencyValid && jobTimeoutValid,
    checks,
    missingCritical,
    warnings,
    validatedAt: new Date().toISOString(),
  };
}

/**
 * Redacts credentials and sensitive tokens from structured log payloads before emitting.
 */
export function redactLogPayload(input: Record<string, unknown>): Record<string, unknown> {
  const sensitiveKeyPattern = /(password|secret|token|api[_-]?key|authorization|cookie|credential|dsn)/i;
  const out: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(input)) {
    if (sensitiveKeyPattern.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }
    if (typeof val === 'string') {
      out[key] = val
        .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
        .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]')
        .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]');
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      out[key] = redactLogPayload(val as Record<string, unknown>);
    } else {
      out[key] = val;
    }
  }
  return out;
}
