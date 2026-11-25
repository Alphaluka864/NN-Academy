#!/usr/bin/env node
/**
 * Document 19 Local Development Preflight & Environment Verification CLI
 * Usage: node infrastructure/scripts/dev-preflight.mjs
 */

import 'dotenv/config';
import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import pg from 'pg';

const execFileAsync = promisify(execFile);

async function probeTool(tool, args) {
  try {
    const { stdout } = await execFileAsync(tool, args, { timeout: 2500 });
    return {
      tool,
      available: true,
      version: stdout.trim().split('\n')[0]?.trim() || 'detected',
    };
  } catch {
    return { tool, available: false, version: null };
  }
}

async function fileExists(relPath) {
  try {
    await fs.access(path.resolve(process.cwd(), relPath));
    return true;
  } catch {
    return false;
  }
}

async function checkObjectStorageRoundTrip() {
  const storeDir = path.resolve(process.cwd(), process.env.OBJECT_STORE_DIR || '.nna-object-store');
  const relKey = path.join('env-preflight-cli', `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.txt`);
  const fullPath = path.join(storeDir, relKey);
  const payload = Buffer.from(`nna-preflight-cli:${crypto.randomUUID()}`, 'utf8');
  const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

  try {
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, payload);
    const readBack = await fs.readFile(fullPath);
    const actualSha = crypto.createHash('sha256').update(readBack).digest('hex');
    const verified = actualSha === expectedSha && readBack.equals(payload);
    return {
      passed: verified,
      detail: verified ? `Object store verified (${storeDir})` : 'SHA-256 mismatch',
    };
  } catch (err) {
    return {
      passed: false,
      detail: err instanceof Error ? err.message : 'Object store write error',
    };
  } finally {
    try {
      await fs.rm(fullPath, { force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

async function checkPostgres() {
  if (!process.env.SQL_HOST || !process.env.SQL_USER || !process.env.SQL_DB_NAME) {
    return {
      configured: false,
      passed: true,
      detail: 'SQL_* env vars not configured; skipped live DB probe',
    };
  }
  const pool = new pg.Pool({
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    connectionTimeoutMillis: 10000,
    max: 1,
  });
  try {
    const started = Date.now();
    const res = await pool.query('SELECT current_database() AS db_name, version() AS pg_version');
    const row = res.rows[0] || {};
    const shortVer = typeof row.pg_version === 'string' ? row.pg_version.split(',')[0] : 'PostgreSQL';
    return {
      configured: true,
      passed: true,
      detail: `Connected to ${row.db_name} (${shortVer}, ${Date.now() - started}ms)`,
    };
  } catch (err) {
    return {
      configured: true,
      passed: false,
      detail: err instanceof Error ? err.message : 'PostgreSQL connection error',
    };
  } finally {
    await pool.end();
  }
}

async function checkIsolatedPython() {
  const pythonBin = process.env.PYTHON_WORKER_BIN || '/usr/bin/python3';
  try {
    const { stdout } = await execFileAsync(
      pythonBin,
      [
        '-I',
        '-c',
        [
          'import json, math, sys',
          'has_numpy = False',
          'has_torch = False',
          'try:',
          '  import numpy; has_numpy = True',
          'except Exception: pass',
          'try:',
          '  import torch; has_torch = True',
          'except Exception: pass',
          'sig0 = 1.0 / (1.0 + math.exp(0.0))',
          'print(json.dumps({"python": sys.version.split()[0], "sig0": sig0, "numpy": has_numpy, "torch": has_torch}))',
        ].join('\n'),
      ],
      { timeout: 4000 }
    );
    const parsed = JSON.parse(stdout.trim());
    return {
      passed: parsed.sig0 === 0.5,
      detail: `python=${parsed.python} numpy=${parsed.numpy} torch=${parsed.torch}`,
      capabilities: parsed,
    };
  } catch (err) {
    return {
      passed: false,
      detail: err instanceof Error ? err.message : 'Isolated python3 -I failed',
      capabilities: null,
    };
  }
}

async function main() {
  const started = Date.now();
  const [nodeTool, npmTool, pythonTool, gitTool, dockerTool, makeTool] = await Promise.all([
    probeTool('node', ['--version']),
    probeTool('npm', ['--version']),
    probeTool('python3', ['--version']),
    probeTool('git', ['--version']),
    probeTool('docker', ['--version']),
    probeTool('make', ['--version']),
  ]);

  const repoPaths = [
    '.gitignore',
    '.env.example',
    'README.md',
    'Makefile',
    'docker-compose.yml',
    'infrastructure/runbooks/development-setup.md',
  ];
  const repoChecks = await Promise.all(
    repoPaths.map(async (p) => ({ path: p, present: await fileExists(p) }))
  );
  const allRepoPresent = repoChecks.every((r) => r.present);

  const [storageCheck, dbCheck, pythonCheck] = await Promise.all([
    checkObjectStorageRoundTrip(),
    checkPostgres(),
    checkIsolatedPython(),
  ]);

  const checks = [
    {
      id: 'node-npm-runtime',
      passed: nodeTool.available && npmTool.available,
      detail: `node=${nodeTool.version ?? 'missing'} npm=${npmTool.version ?? 'missing'}`,
    },
    {
      id: 'repo-hygiene-files',
      passed: allRepoPresent,
      detail: allRepoPresent
        ? `${repoChecks.length}/${repoChecks.length} setup & runbook files present`
        : `Missing: ${repoChecks.filter((r) => !r.present).map((r) => r.path).join(', ')}`,
    },
    {
      id: 'object-storage-roundtrip',
      passed: storageCheck.passed,
      detail: storageCheck.detail,
    },
    {
      id: 'postgres-connectivity',
      passed: dbCheck.passed,
      detail: dbCheck.detail,
    },
    {
      id: 'isolated-python-worker',
      passed: pythonCheck.passed,
      detail: pythonCheck.detail,
    },
  ];

  const ok = checks.every((c) => c.passed);
  const report = {
    ok,
    durationMs: Date.now() - started,
    hostTools: [nodeTool, npmTool, pythonTool, gitTool, dockerTool, makeTool],
    checks,
    capabilities: pythonCheck.capabilities,
  };

  console.log(JSON.stringify(report, null, 2));
  if (!ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
