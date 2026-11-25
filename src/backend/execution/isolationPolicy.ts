import path from 'path';
import { ValidationError } from '../core/errors.ts';
import { ResolvedExecutionPolicy } from './runtimeProfiles.ts';

export const MAX_PROJECT_FILES = 16;
export const MAX_SINGLE_PROJECT_FILE_BYTES = 256 * 1024;
export const MAX_TOTAL_PROJECT_BYTES = 1024 * 1024;
export const MAX_OUTPUT_ARTIFACT_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_JOB_ARTIFACT_BYTES = 5 * 1024 * 1024;
export const MAX_OUTPUT_ARTIFACTS_PER_JOB = 10;

const ALLOWED_PROJECT_FILE_EXTENSIONS = new Set(['.py', '.json', '.csv', '.txt', '.md']);
const ALLOWED_OUTPUT_EXTENSIONS = new Set(['.json', '.csv', '.txt', '.md', '.py']);

const FORBIDDEN_FILENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  'id_rsa',
  'id_ed25519',
  'credentials.json',
  'firebase-applet-config.json',
]);

export function sanitizeTerminalOutput(raw: string, maxChars = 32768): string {
  // Strip ANSI CSI/OSC escape sequences and dangerous C0 control characters while preserving \n and \t
  const withoutAnsi = raw
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b[@-Z\\-_]/g, '');
  const clean = withoutAnsi.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  return clean.length > maxChars ? clean.slice(0, maxChars) : clean;
}

export function normalizeSafeRelativePath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new ValidationError('File path must be a non-empty string.');
  }
  if (rawPath.includes('\0') || rawPath.includes('\\')) {
    throw new ValidationError(`Invalid characters in workspace path '${rawPath}'.`);
  }
  if (rawPath.startsWith('/')) {
    throw new ValidationError(`Absolute paths are prohibited in workspace: '${rawPath}'.`);
  }
  const normalized = path.posix.normalize(rawPath).replace(/^\.\//, '');
  if (
    !normalized ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    throw new ValidationError(`Path traversal blocked in workspace path: '${rawPath}'.`);
  }
  const baseName = path.posix.basename(normalized).toLowerCase();
  if (FORBIDDEN_FILENAMES.has(baseName)) {
    throw new ValidationError(`Restricted filename '${baseName}' is not permitted in workspace.`);
  }
  return normalized;
}

export function validateProjectFilesAndEntrypoint(params: {
  code: string;
  files?: Record<string, string>;
  entrypoint?: string;
}): { normalizedEntrypoint: string; normalizedFiles: Record<string, string> } {
  const normalizedEntrypoint = normalizeSafeRelativePath(params.entrypoint || 'main.py');
  if (!normalizedEntrypoint.endsWith('.py')) {
    throw new ValidationError('Execution entrypoint must be a .py Python source file.');
  }

  const normalizedFiles: Record<string, string> = {};
  let totalBytes = 0;

  if (params.files && Object.keys(params.files).length > 0) {
    const entries = Object.entries(params.files);
    if (entries.length > MAX_PROJECT_FILES) {
      throw new ValidationError(`Project exceeds maximum of ${MAX_PROJECT_FILES} files.`);
    }
    for (const [rawName, content] of entries) {
      const safeRel = normalizeSafeRelativePath(rawName);
      const ext = path.posix.extname(safeRel).toLowerCase();
      if (!ALLOWED_PROJECT_FILE_EXTENSIONS.has(ext)) {
        throw new ValidationError(`Unsupported workspace file extension '${ext}' on '${safeRel}'.`);
      }
      if (typeof content !== 'string') {
        throw new ValidationError(`Workspace file '${safeRel}' must have UTF-8 text content.`);
      }
      const byteLen = Buffer.byteLength(content, 'utf8');
      if (byteLen > MAX_SINGLE_PROJECT_FILE_BYTES) {
        throw new ValidationError(`Workspace file '${safeRel}' exceeds 256 KB per-file limit.`);
      }
      totalBytes += byteLen;
      if (totalBytes > MAX_TOTAL_PROJECT_BYTES) {
        throw new ValidationError('Project workspace exceeds 1 MB total source limit.');
      }
      normalizedFiles[safeRel] = content;
    }
  }

  if (!(normalizedEntrypoint in normalizedFiles)) {
    normalizedFiles[normalizedEntrypoint] = params.code;
  }

  return { normalizedEntrypoint, normalizedFiles };
}

export function validateCollectedOutputFile(filename: string, buf: Buffer): {
  safeName: string;
  mimeType: string;
  kind: 'checkpoint' | 'pytorch_export' | 'metrics_curve' | 'report' | 'dataset_snapshot';
} {
  const safeName = normalizeSafeRelativePath(filename);
  if (safeName.includes('/')) {
    throw new ValidationError(`Output artifacts must be flat filenames inside outputs/: '${safeName}'.`);
  }
  const ext = path.posix.extname(safeName).toLowerCase();
  if (!ALLOWED_OUTPUT_EXTENSIONS.has(ext)) {
    throw new ValidationError(`Disallowed output artifact extension '${ext}'.`);
  }
  if (buf.byteLength === 0 || buf.byteLength > MAX_OUTPUT_ARTIFACT_BYTES) {
    throw new ValidationError(`Output artifact '${safeName}' exceeds allowed size bounds (1B - 2MB).`);
  }
  // Reject binary executable signatures (ELF, PE/MZ, Mach-O)
  if (buf.byteLength >= 4) {
    if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
      throw new ValidationError(`Executable ELF binary rejected in output '${safeName}'.`);
    }
    if (buf[0] === 0x4d && buf[1] === 0x5a) {
      throw new ValidationError(`Executable PE/MZ binary rejected in output '${safeName}'.`);
    }
    if (
      (buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
      (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xce)
    ) {
      throw new ValidationError(`Executable Mach-O binary rejected in output '${safeName}'.`);
    }
  }

  const mimeType =
    ext === '.json'
      ? 'application/json'
      : ext === '.csv'
        ? 'text/csv'
        : ext === '.py'
          ? 'text/plain'
          : 'text/plain';

  const lower = safeName.toLowerCase();
  const kind =
    ext === '.py'
      ? 'pytorch_export'
      : lower.includes('metric') || lower.includes('history') || lower.includes('loss')
        ? 'metrics_curve'
        : lower.includes('checkpoint') || lower.includes('model') || lower.includes('weight')
          ? 'checkpoint'
          : lower.includes('dataset') || ext === '.csv'
            ? 'dataset_snapshot'
            : 'report';

  return { safeName, mimeType, kind };
}

export function buildHardenedDockerArgs(params: {
  workspaceHostDir: string;
  inputsHostDir: string;
  outputsHostDir: string;
  runnerHostPath: string;
  policy: ResolvedExecutionPolicy;
}): string[] {
  return [
    'run',
    '--rm',
    '--init',
    '--user',
    '65534:65534',
    '--cap-drop=ALL',
    '--security-opt',
    'no-new-privileges:true',
    '--network=none',
    '--read-only',
    '--pids-limit',
    String(params.policy.pidLimit),
    '--cpus',
    String(params.policy.cpuLimit),
    '--memory',
    `${params.policy.memoryLimitMb}m`,
    '--memory-swap',
    `${params.policy.memoryLimitMb}m`,
    '--tmpfs',
    `/tmp:rw,noexec,nosuid,nodev,size=${params.policy.diskQuotaMb}m`,
    '-e',
    'PYTHONDONTWRITEBYTECODE=1',
    '-e',
    'PYTHONNOUSERSITE=1',
    '-e',
    'HOME=/tmp',
    '-v',
    `${params.workspaceHostDir}:/sandbox/workspace:ro`,
    '-v',
    `${params.inputsHostDir}:/sandbox/inputs:ro`,
    '-v',
    `${params.outputsHostDir}:/sandbox/outputs:rw`,
    '-v',
    `${params.runnerHostPath}:/sandbox/runner.py:ro`,
    '--workdir',
    '/sandbox',
    params.policy.profile.imageRef,
    'python3',
    '-I',
    '/sandbox/runner.py',
  ];
}
