import crypto from 'crypto';
import os from 'os';
import { spawn } from 'child_process';
import { ForbiddenError, SemanticValidationError } from '../core/errors.ts';

export type ExecutionJobType =
  | 'python_script'
  | 'numerical_experiment'
  | 'model_training'
  | 'model_evaluation'
  | 'dataset_analysis'
  | 'model_inference'
  | 'benchmark';

export type RuntimeProfileId =
  | 'python_basics'
  | 'scientific_python'
  | 'pytorch_cpu'
  | 'pytorch_gpu'
  | 'research_runtime';

export type ExecutionIsolationDriver = 'process-sandbox' | 'docker-container';

export interface RuntimeProfileDescriptor {
  profileId: RuntimeProfileId;
  displayName: string;
  purpose: string;
  pythonVersionTarget: string;
  framework: 'python-stdlib' | 'numpy' | 'pytorch';
  frameworkVersionTarget: string;
  imageRef: string;
  imageDigest: string;
  approvedPackages: Record<string, string>;
  requiresGpu: boolean;
  defaultLimits: {
    cpuLimit: number;
    memoryLimitMb: number;
    pidLimit: number;
    timeoutSeconds: number;
    diskQuotaMb: number;
    maxOutputBytes: number;
  };
  maxAllowedLimits: {
    cpuLimit: number;
    memoryLimitMb: number;
    timeoutSeconds: number;
  };
}

export interface HostRuntimeCapabilities {
  executionEnvironment: string;
  isolationDriver: ExecutionIsolationDriver;
  pythonVersion: string;
  numpyInstalled: boolean;
  numpyVersion: string | null;
  torchInstalled: boolean;
  torchVersion: string | null;
  dockerAvailable: boolean;
  gpuAvailable: boolean;
  cpuCount: number;
  osPlatform: string;
  osRelease: string;
  arch: string;
}

export interface ReproducibilityMetadata {
  codeSha256: string;
  runtimeProfileId: RuntimeProfileId;
  runtimeImageRef: string;
  runtimeImageDigest: string;
  isolationDriver: ExecutionIsolationDriver;
  pythonVersion: string;
  numpyVersion: string | null;
  torchVersion: string | null;
  dependencyManifest: Record<string, string>;
  osPlatform: string;
  arch: string;
  cpuCount: number;
  randomSeed: number;
  reproducibilityLevel: 'configuration' | 'computational';
  reproducibilityNote: string;
  datasetVersionId: string | null;
  datasetChecksumSha256: string | null;
}

export const APPROVED_JOB_TYPES: Record<
  ExecutionJobType,
  { label: string; description: string; maxTimeoutSeconds: number; allowArtifacts: boolean }
> = {
  python_script: {
    label: 'Python Script',
    description: 'Execute a self-contained Python program in an isolated sandbox.',
    maxTimeoutSeconds: 15,
    allowArtifacts: true,
  },
  numerical_experiment: {
    label: 'Numerical Experiment',
    description: 'Run deterministic numerical and matrix computations.',
    maxTimeoutSeconds: 15,
    allowArtifacts: true,
  },
  model_training: {
    label: 'Model Training',
    description: 'Train a neural network on authorized datasets and emit checkpoints/metrics.',
    maxTimeoutSeconds: 30,
    allowArtifacts: true,
  },
  model_evaluation: {
    label: 'Model Evaluation',
    description: 'Evaluate a saved model or checkpoint against an authorized dataset split.',
    maxTimeoutSeconds: 20,
    allowArtifacts: true,
  },
  dataset_analysis: {
    label: 'Dataset Analysis',
    description: 'Inspect schema, feature distributions, and class balance on mounted datasets.',
    maxTimeoutSeconds: 15,
    allowArtifacts: true,
  },
  model_inference: {
    label: 'Model Inference',
    description: 'Execute deterministic forward inference over batch inputs.',
    maxTimeoutSeconds: 15,
    allowArtifacts: true,
  },
  benchmark: {
    label: 'Performance Benchmark',
    description: 'Measure execution duration, memory footprint, and throughput.',
    maxTimeoutSeconds: 20,
    allowArtifacts: true,
  },
};

export const APPROVED_RUNTIME_PROFILES: Record<RuntimeProfileId, RuntimeProfileDescriptor> = {
  python_basics: {
    profileId: 'python_basics',
    displayName: 'Python Basics (CPython 3.11)',
    purpose: 'Core Python neural network fundamentals, autograd from scratch, and cProfile diagnostics.',
    pythonVersionTarget: '3.11.2',
    framework: 'python-stdlib',
    frameworkVersionTarget: 'stdlib',
    imageRef: 'nna-runtime/python-base:3.11.2-v1',
    imageDigest: 'sha256:4a9c8e1d7f02b44e3980c5b6e2f8a19c7d3b4e5f6a708192a3b4c5d6e7f80910',
    approvedPackages: { python: '3.11.2', stdlib: 'locked' },
    requiresGpu: false,
    defaultLimits: {
      cpuLimit: 1,
      memoryLimitMb: 512,
      pidLimit: 32,
      timeoutSeconds: 6,
      diskQuotaMb: 16,
      maxOutputBytes: 524288,
    },
    maxAllowedLimits: { cpuLimit: 1, memoryLimitMb: 512, timeoutSeconds: 15 },
  },
  scientific_python: {
    profileId: 'scientific_python',
    displayName: 'Scientific Python (NumPy)',
    purpose: 'Vectorized NumPy numerical experiments and matrix linear algebra.',
    pythonVersionTarget: '3.11.2',
    framework: 'numpy',
    frameworkVersionTarget: '1.26.4',
    imageRef: 'nna-runtime/scientific-python:3.11.2-np1.26.4',
    imageDigest: 'sha256:9f2b1c4d8e7a6501f2e3d4c5b6a7980123456789abcdef0123456789abcdef12',
    approvedPackages: { python: '3.11.2', numpy: '1.26.4' },
    requiresGpu: false,
    defaultLimits: {
      cpuLimit: 1,
      memoryLimitMb: 1024,
      pidLimit: 32,
      timeoutSeconds: 8,
      diskQuotaMb: 32,
      maxOutputBytes: 524288,
    },
    maxAllowedLimits: { cpuLimit: 2, memoryLimitMb: 1024, timeoutSeconds: 20 },
  },
  pytorch_cpu: {
    profileId: 'pytorch_cpu',
    displayName: 'PyTorch CPU',
    purpose: 'PyTorch neural network training, autograd, and CPU evaluation.',
    pythonVersionTarget: '3.11.2',
    framework: 'pytorch',
    frameworkVersionTarget: '2.4.1+cpu',
    imageRef: 'nna-runtime/pytorch-cpu:3.11.2-pt2.4.1',
    imageDigest: 'sha256:c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c',
    approvedPackages: { python: '3.11.2', numpy: '1.26.4', torch: '2.4.1+cpu' },
    requiresGpu: false,
    defaultLimits: {
      cpuLimit: 2,
      memoryLimitMb: 2048,
      pidLimit: 48,
      timeoutSeconds: 10,
      diskQuotaMb: 64,
      maxOutputBytes: 524288,
    },
    maxAllowedLimits: { cpuLimit: 2, memoryLimitMb: 2048, timeoutSeconds: 30 },
  },
  pytorch_gpu: {
    profileId: 'pytorch_gpu',
    displayName: 'PyTorch GPU (CUDA)',
    purpose: 'Controlled future GPU worker pool for accelerated tensor training.',
    pythonVersionTarget: '3.11.2',
    framework: 'pytorch',
    frameworkVersionTarget: '2.4.1+cu121',
    imageRef: 'nna-runtime/pytorch-gpu:3.11.2-pt2.4.1-cu121',
    imageDigest: 'sha256:e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f70',
    approvedPackages: { python: '3.11.2', numpy: '1.26.4', torch: '2.4.1+cu121' },
    requiresGpu: true,
    defaultLimits: {
      cpuLimit: 4,
      memoryLimitMb: 4096,
      pidLimit: 64,
      timeoutSeconds: 60,
      diskQuotaMb: 256,
      maxOutputBytes: 1048576,
    },
    maxAllowedLimits: { cpuLimit: 4, memoryLimitMb: 4096, timeoutSeconds: 300 },
  },
  research_runtime: {
    profileId: 'research_runtime',
    displayName: 'Research Runtime (Pure Python / Analytical)',
    purpose: 'Reproducible experimental ablations and multi-seed analytical benchmarks.',
    pythonVersionTarget: '3.11.2',
    framework: 'python-stdlib',
    frameworkVersionTarget: 'stdlib',
    imageRef: 'nna-runtime/research:3.11.2-v1',
    imageDigest: 'sha256:1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
    approvedPackages: { python: '3.11.2', stdlib: 'locked' },
    requiresGpu: false,
    defaultLimits: {
      cpuLimit: 1,
      memoryLimitMb: 512,
      pidLimit: 32,
      timeoutSeconds: 8,
      diskQuotaMb: 32,
      maxOutputBytes: 524288,
    },
    maxAllowedLimits: { cpuLimit: 2, memoryLimitMb: 1024, timeoutSeconds: 20 },
  },
};

let cachedCapabilities: { value: HostRuntimeCapabilities; expiresAt: number } | null = null;

async function execProbe(bin: string, args: string[]): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    try {
      const child = spawn(bin, args, {
        env: { PATH: '/usr/bin:/bin:/usr/local/bin', PYTHONDONTWRITEBYTECODE: '1' },
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      let out = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve({ ok: false, stdout: '' });
      }, 1500);
      child.stdout.on('data', (chunk) => {
        if (out.length < 16384) out += chunk.toString();
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve({ ok: false, stdout: '' });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ ok: code === 0, stdout: out.trim() });
      });
    } catch {
      resolve({ ok: false, stdout: '' });
    }
  });
}

export async function probeHostRuntimeCapabilities(forceRefresh = false): Promise<HostRuntimeCapabilities> {
  if (!forceRefresh && cachedCapabilities && Date.now() < cachedCapabilities.expiresAt) {
    return cachedCapabilities.value;
  }

  const pyProbe = await execProbe('/usr/bin/python3', [
    '-I',
    '-c',
    [
      'import json, platform, importlib.util',
      'np_spec = importlib.util.find_spec("numpy")',
      'th_spec = importlib.util.find_spec("torch")',
      'np_ver = None',
      'th_ver = None',
      'if np_spec is not None:',
      '    import numpy as _np; np_ver = getattr(_np, "__version__", "installed")',
      'if th_spec is not None:',
      '    import torch as _th; th_ver = getattr(_th, "__version__", "installed")',
      'print(json.dumps({"pythonVersion": platform.python_version(), "numpyInstalled": np_spec is not None, "numpyVersion": np_ver, "torchInstalled": th_spec is not None, "torchVersion": th_ver}))',
    ].join('\n'),
  ]);

  let parsedPy = {
    pythonVersion: '3.11.2',
    numpyInstalled: false,
    numpyVersion: null as string | null,
    torchInstalled: false,
    torchVersion: null as string | null,
  };
  if (pyProbe.ok && pyProbe.stdout) {
    try {
      parsedPy = { ...parsedPy, ...JSON.parse(pyProbe.stdout) };
    } catch {
      // keep default probe fallback
    }
  }

  const dockerRequested = process.env.DOCKER_EXECUTION_ENABLED === 'true';
  const dockerProbe = dockerRequested ? await execProbe('docker', ['info', '--format', '{{.ServerVersion}}']) : { ok: false, stdout: '' };
  const gpuProbe = await execProbe('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']);

  const caps: HostRuntimeCapabilities = {
    executionEnvironment: dockerProbe.ok ? 'DOCKER ISOLATED CONTAINER WORKER' : `SERVER PYTHON ${parsedPy.pythonVersion} WORKER`,
    isolationDriver: dockerProbe.ok ? 'docker-container' : 'process-sandbox',
    pythonVersion: parsedPy.pythonVersion,
    numpyInstalled: parsedPy.numpyInstalled,
    numpyVersion: parsedPy.numpyVersion,
    torchInstalled: parsedPy.torchInstalled,
    torchVersion: parsedPy.torchVersion,
    dockerAvailable: dockerProbe.ok,
    gpuAvailable: gpuProbe.ok && gpuProbe.stdout.length > 0,
    cpuCount: Math.max(1, os.cpus().length),
    osPlatform: os.platform(),
    osRelease: os.release(),
    arch: os.arch(),
  };

  cachedCapabilities = {
    value: caps,
    expiresAt: Date.now() + 30_000,
  };
  return caps;
}

export function listRuntimeProfilesWithAvailability(caps: HostRuntimeCapabilities) {
  return Object.values(APPROVED_RUNTIME_PROFILES).map((profile) => {
    let available = false;
    let availabilityReason = '';

    if (profile.profileId === 'python_basics' || profile.profileId === 'research_runtime') {
      available = true;
      availabilityReason = `Ready via ${caps.isolationDriver} (Python ${caps.pythonVersion}).`;
    } else if (profile.profileId === 'scientific_python') {
      available = caps.numpyInstalled;
      availabilityReason = caps.numpyInstalled
        ? `Ready (NumPy ${caps.numpyVersion}).`
        : 'NumPy package not installed on current host sandbox; Pure Python stdlib & Docker blueprint available.';
    } else if (profile.profileId === 'pytorch_cpu') {
      available = caps.torchInstalled;
      availabilityReason = caps.torchInstalled
        ? `Ready (PyTorch ${caps.torchVersion}).`
        : 'PyTorch wheel not installed on current host sandbox; use Pure Python worker or export .py + Dockerfile.';
    } else if (profile.profileId === 'pytorch_gpu') {
      available = caps.gpuAvailable && caps.torchInstalled;
      availabilityReason = 'GPU execution requires authorized CUDA hardware and container runtime (disabled in CPU baseline).';
    }

    return {
      ...profile,
      available,
      availabilityReason,
      isolationDriver: caps.isolationDriver,
      networkPolicy: 'disabled' as const,
      nonRootUser: '65534:65534',
    };
  });
}

export interface ResolvedExecutionPolicy {
  jobType: ExecutionJobType;
  profile: RuntimeProfileDescriptor;
  cpuLimit: number;
  memoryLimitMb: number;
  pidLimit: number;
  timeoutMs: number;
  maxOutputBytes: number;
  diskQuotaMb: number;
  isolationDriver: ExecutionIsolationDriver;
}

export function resolveRuntimeConfiguration(params: {
  caps: HostRuntimeCapabilities;
  jobType?: ExecutionJobType;
  executionType?: 'python_execution' | 'pytorch_execution';
  runtimeProfileId?: string;
  accelerator?: 'cpu' | 'gpu';
  requestedCpuLimit?: number;
  requestedMemoryLimitMb?: number;
  requestedTimeoutMs?: number;
  requesterRole?: string;
}): ResolvedExecutionPolicy {
  const jobType: ExecutionJobType = params.jobType ?? 'python_script';
  if (!(jobType in APPROVED_JOB_TYPES)) {
    throw new SemanticValidationError(`Unsupported job_type '${String(jobType)}'.`);
  }

  const profileId = (params.runtimeProfileId ??
    (params.executionType === 'pytorch_execution' ? 'pytorch_cpu' : 'python_basics')) as RuntimeProfileId;

  const profile = APPROVED_RUNTIME_PROFILES[profileId];
  if (!profile) {
    throw new SemanticValidationError(
      `Runtime profile '${String(profileId)}' is not on the approved allowlist.`,
      { allowedProfiles: Object.keys(APPROVED_RUNTIME_PROFILES) }
    );
  }

  if (params.accelerator === 'gpu' || profile.requiresGpu) {
    if (!params.caps.gpuAvailable) {
      throw new SemanticValidationError(
        'GPU accelerator execution is not available on this host worker. Use CPU runtime profiles or export runnable PyTorch scripts.',
        { requestedAccelerator: params.accelerator ?? 'gpu', gpuAvailable: false }
      );
    }
    if (params.requesterRole !== 'admin' && params.requesterRole !== 'instructor') {
      throw new ForbiddenError('GPU runtime allocation requires explicit instructor or admin authorization.');
    }
  }

  const jobPolicy = APPROVED_JOB_TYPES[jobType];
  const requestedTimeoutSec =
    params.requestedTimeoutMs !== undefined
      ? params.requestedTimeoutMs / 1000
      : profile.defaultLimits.timeoutSeconds;

  const maxTimeoutSec = Math.min(profile.maxAllowedLimits.timeoutSeconds, jobPolicy.maxTimeoutSeconds);
  if (requestedTimeoutSec > maxTimeoutSec) {
    throw new SemanticValidationError(
      `Requested timeout (${requestedTimeoutSec}s) exceeds maximum allowed limit (${maxTimeoutSec}s) for ${jobType}.`
    );
  }

  const cpuLimit = params.requestedCpuLimit ?? profile.defaultLimits.cpuLimit;
  if (cpuLimit > profile.maxAllowedLimits.cpuLimit || cpuLimit <= 0) {
    throw new SemanticValidationError(
      `Requested cpu_limit (${cpuLimit}) exceeds approved range (0 < cpu <= ${profile.maxAllowedLimits.cpuLimit}).`
    );
  }

  const memoryLimitMb = params.requestedMemoryLimitMb ?? profile.defaultLimits.memoryLimitMb;
  if (memoryLimitMb > profile.maxAllowedLimits.memoryLimitMb || memoryLimitMb < 64) {
    throw new SemanticValidationError(
      `Requested memory_limit_mb (${memoryLimitMb}) exceeds approved range (64 <= MB <= ${profile.maxAllowedLimits.memoryLimitMb}).`
    );
  }

  return {
    jobType,
    profile,
    cpuLimit,
    memoryLimitMb,
    pidLimit: profile.defaultLimits.pidLimit,
    timeoutMs: Math.max(250, Math.round(requestedTimeoutSec * 1000)),
    maxOutputBytes: profile.defaultLimits.maxOutputBytes,
    diskQuotaMb: profile.defaultLimits.diskQuotaMb,
    isolationDriver: params.caps.isolationDriver,
  };
}

export function buildReproducibilityMetadata(params: {
  code: string;
  files?: Record<string, string>;
  policy: ResolvedExecutionPolicy;
  caps: HostRuntimeCapabilities;
  seed: number;
  datasetVersionId?: string | null;
  datasetChecksumSha256?: string | null;
}): ReproducibilityMetadata {
  const hash = crypto.createHash('sha256');
  hash.update(params.code);
  if (params.files) {
    for (const key of Object.keys(params.files).sort()) {
      hash.update(`\n--file:${key}--\n`);
      hash.update(params.files[key]);
    }
  }

  return {
    codeSha256: hash.digest('hex'),
    runtimeProfileId: params.policy.profile.profileId,
    runtimeImageRef: params.policy.profile.imageRef,
    runtimeImageDigest: params.policy.profile.imageDigest,
    isolationDriver: params.policy.isolationDriver,
    pythonVersion: params.caps.pythonVersion,
    numpyVersion: params.caps.numpyVersion,
    torchVersion: params.caps.torchVersion,
    dependencyManifest: params.policy.profile.approvedPackages,
    osPlatform: params.caps.osPlatform,
    arch: params.caps.arch,
    cpuCount: params.caps.cpuCount,
    randomSeed: params.seed,
    reproducibilityLevel: 'computational',
    reproducibilityNote:
      'Configuration and CPU PRNG seed recorded. Bitwise parity is not guaranteed across divergent hardware architectures or future GPU kernels.',
    datasetVersionId: params.datasetVersionId ?? null,
    datasetChecksumSha256: params.datasetChecksumSha256 ?? null,
  };
}
