import crypto from 'crypto';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { spawn, ChildProcess } from 'child_process';
import {
  MAX_OUTPUT_ARTIFACTS_PER_JOB,
  MAX_TOTAL_JOB_ARTIFACT_BYTES,
  buildHardenedDockerArgs,
  sanitizeTerminalOutput,
  validateCollectedOutputFile,
  validateProjectFilesAndEntrypoint,
} from './isolationPolicy.ts';
import {
  ExecutionIsolationDriver,
  ResolvedExecutionPolicy,
  probeHostRuntimeCapabilities,
} from './runtimeProfiles.ts';

export interface PythonCapabilitiesResult {
  executionEnvironment: string;
  isolationDriver: ExecutionIsolationDriver;
  pythonVersion: string;
  numpyInstalled: boolean;
  numpyVersion: string | null;
  torchInstalled: boolean;
  torchVersion: string | null;
  dockerAvailable: boolean;
  gpuAvailable: boolean;
}

export interface MountedDatasetInput {
  datasetId: string;
  versionId: string;
  filename: string;
  content: Buffer;
  sha256: string;
}

export interface CollectedOutputArtifact {
  filename: string;
  mimeType: string;
  kind: 'checkpoint' | 'pytorch_export' | 'metrics_curve' | 'report' | 'dataset_snapshot';
  sha256: string;
  sizeBytes: number;
  contentBase64: string;
}

export interface PythonExecutionWorkerInput {
  code: string;
  files?: Record<string, string>;
  entrypoint?: string;
  datasetId: 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
  sampleCount: number;
  noise: number;
  seed: number;
  timeoutMs?: number;
  policy?: ResolvedExecutionPolicy;
  mountedDataset?: MountedDatasetInput | null;
  onSpawn?: (child: ChildProcess, cancelFn: () => void) => void;
}

export interface PythonExecutionWorkerPayload {
  executionEnvironment: string;
  isolationDriver: ExecutionIsolationDriver;
  pythonVersion: string;
  numpyInstalled: boolean;
  torchInstalled: boolean;
  durationMs: number;
  startupMs: number;
  executionMs: number;
  peakMemoryKb: number;
  outputBytes: number;
  resourceExhausted?: boolean;
  stdout: string;
  stderr: string;
  variables: Array<{
    name: string;
    pyType: string;
    shape: string;
    sizeBytes: number;
    preview: string;
  }>;
  plotHistory: Array<{
    epoch: number;
    trainLoss: number;
    valLoss: number | null;
    valAcc: number | null;
  }>;
  exportedModel: Record<string, unknown> | null;
  profileSummary: Record<string, unknown> | null;
  collectedOutputs: CollectedOutputArtifact[];
  exception: {
    type: string;
    message: string;
    line: number | null;
    traceback: string;
    hint: string;
  } | null;
}

export interface PythonTrainWorkerInput {
  dataset: 'xor' | 'circle' | 'moons';
  hiddenUnits: number;
  epochs: number;
  learningRate: number;
  optimizer: 'adam' | 'sgd';
  activation: 'tanh' | 'relu' | 'sigmoid';
  seed: number;
}

export async function probePythonCapabilities(): Promise<PythonCapabilitiesResult> {
  const caps = await probeHostRuntimeCapabilities();
  return {
    executionEnvironment: caps.executionEnvironment,
    isolationDriver: caps.isolationDriver,
    pythonVersion: caps.pythonVersion,
    numpyInstalled: caps.numpyInstalled,
    numpyVersion: caps.numpyVersion,
    torchInstalled: caps.torchInstalled,
    torchVersion: caps.torchVersion,
    dockerAvailable: caps.dockerAvailable,
    gpuAvailable: caps.gpuAvailable,
  };
}

export async function runIsolatedPythonWorker(
  input: PythonExecutionWorkerInput
): Promise<PythonExecutionWorkerPayload> {
  const policyTimeoutMs = input.policy?.timeoutMs ?? input.timeoutMs ?? 6000;
  const timeoutMs = Math.max(250, Math.min(60000, Math.round(policyTimeoutMs)));
  const cpuLimitSec = Math.max(1, Math.ceil(input.policy?.cpuLimit ?? Math.ceil(timeoutMs / 1000)));
  const memoryLimitMb = Math.max(128, Math.min(4096, Math.round(input.policy?.memoryLimitMb ?? 512)));
  const diskQuotaMb = Math.max(4, Math.min(256, Math.round(input.policy?.diskQuotaMb ?? 16)));
  const maxOutputBytes = Math.max(8192, Math.min(2 * 1024 * 1024, input.policy?.maxOutputBytes ?? 524288));

  const { normalizedEntrypoint, normalizedFiles } = validateProjectFilesAndEntrypoint({
    code: input.code,
    files: input.files,
    entrypoint: input.entrypoint,
  });

  const reservedNames = new Set(['os.py', 'sys.py', 'subprocess.py', 'socket.py', 'resource.py', 'builtins.py', 'nna_io.py', 'nna_datasets.py']);
  for (const relPath of Object.keys(normalizedFiles)) {
    if (reservedNames.has(path.posix.basename(relPath).toLowerCase())) {
      throw Object.assign(new Error(`Filename '${relPath}' collides with a reserved sandbox module.`), {
        httpStatus: 400,
      });
    }
  }

  let tmpDir = '';
  let workspaceDir = '';
  let inputsDir = '';
  let outputsDir = '';

  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nna-pyexec-'));
    workspaceDir = path.join(tmpDir, 'workspace');
    inputsDir = path.join(tmpDir, 'inputs');
    outputsDir = path.join(tmpDir, 'outputs');
    await Promise.all([
      fs.mkdir(workspaceDir, { recursive: true }),
      fs.mkdir(inputsDir, { recursive: true }),
      fs.mkdir(outputsDir, { recursive: true }),
    ]);

    const datasetsPyPath = path.join(tmpDir, 'nna_datasets.py');
    const runnerPath = path.join(tmpDir, 'runner.py');

    for (const [relPath, fileContent] of Object.entries(normalizedFiles)) {
      const target = path.resolve(workspaceDir, relPath);
      if (!target.startsWith(workspaceDir + path.sep)) {
        throw new Error(`Invalid workspace path resolution for '${relPath}'.`);
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, fileContent, 'utf-8');
      await fs.chmod(target, 0o444).catch(() => {});
    }

    if (input.mountedDataset) {
      const safeDatasetName = path.posix.basename(input.mountedDataset.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'dataset.json';
      const mountTarget = path.resolve(inputsDir, safeDatasetName);
      if (!mountTarget.startsWith(inputsDir + path.sep)) {
        throw new Error('Invalid dataset mount target path.');
      }
      await fs.writeFile(mountTarget, input.mountedDataset.content);
      await fs.chmod(mountTarget, 0o444).catch(() => {});
    }

    const datasetHelperPy = `import math, random

DEFAULT_DATASET = ${JSON.stringify(input.datasetId)}
DEFAULT_N = ${input.sampleCount}
DEFAULT_NOISE = ${input.noise}
DEFAULT_SEED = ${input.seed}

def load_dataset(name=None, n=None, noise=None, seed=None):
    ds = name or DEFAULT_DATASET
    total = int(n or DEFAULT_N)
    nz = float(DEFAULT_NOISE if noise is None else noise)
    sd = int(seed or DEFAULT_SEED)
    rng = random.Random(sd)
    rows = []
    if ds == 'xor':
        for i in range(total):
            q = i % 4
            x1 = (1.0 if q in (1, 3) else 0.0) * 2.0 - 1.0 + rng.uniform(-nz * 2, nz * 2)
            x2 = (1.0 if q in (2, 3) else 0.0) * 2.0 - 1.0 + rng.uniform(-nz * 2, nz * 2)
            y = 1.0 if q in (1, 2) else 0.0
            rows.append(([round(x1, 5), round(x2, 5)], y, 'val' if i % 5 == 0 else 'train'))
    elif ds == 'circle':
        for i in range(total):
            ang = (i / float(total)) * 2.0 * math.pi + rng.uniform(-nz, nz)
            outer = (i % 2 == 0)
            r = (1.05 if outer else 0.42) + rng.uniform(-nz, nz)
            rows.append(([round(r * math.cos(ang), 5), round(r * math.sin(ang), 5)], 1.0 if outer else 0.0, 'val' if i % 5 == 0 else 'train'))
    elif ds == 'moons':
        half = max(1, total // 2)
        for i in range(total):
            cls = i % 2
            ang = ((i // 2) / float(half)) * math.pi
            x1, x2 = (math.cos(ang), math.sin(ang)) if cls == 0 else (1.0 - math.cos(ang), 1.0 - math.sin(ang) - 0.5)
            rows.append(([round(x1 + rng.uniform(-nz, nz), 5), round(x2 + rng.uniform(-nz, nz), 5)], float(cls), 'val' if i % 5 == 0 else 'train'))
    elif ds == 'spiral':
        half = max(1, total // 2)
        for i in range(total):
            cls = i % 2
            k = i // 2
            r = (k / float(half)) * 1.15 + 0.1
            theta = (k / float(half)) * 2.5 * math.pi + (math.pi if cls == 1 else 0.0)
            rows.append(([round(r * math.cos(theta) + rng.uniform(-nz, nz), 5), round(r * math.sin(theta) + rng.uniform(-nz, nz), 5)], float(cls), 'val' if i % 5 == 0 else 'train'))
    else:
        for i in range(total):
            x1 = rng.uniform(-1.2, 1.2)
            x2 = rng.uniform(-1.2, 1.2)
            y = 1.0 if (x1 * 0.9 + x2 * 0.7 > 0.0) else 0.0
            rows.append(([round(x1, 5), round(x2, 5)], y, 'val' if i % 5 == 0 else 'train'))
    train = [(x, y) for (x, y, sp) in rows if sp == 'train']
    val = [(x, y) for (x, y, sp) in rows if sp == 'val']
    return train, val
`;

    const useDocker = input.policy?.isolationDriver === 'docker-container';
    const sandboxWorkspaceDir = useDocker ? '/sandbox/workspace' : workspaceDir;
    const sandboxInputsDir = useDocker ? '/sandbox/inputs' : inputsDir;
    const sandboxOutputsDir = useDocker ? '/sandbox/outputs' : outputsDir;
    const sandboxDatasetsPath = useDocker ? '/sandbox/nna_datasets.py' : datasetsPyPath;

    const localModuleRoots = Array.from(
      new Set(
        Object.keys(normalizedFiles)
          .filter((f) => f.endsWith('.py'))
          .map((f) => f.split('/')[0].replace(/\.py$/, ''))
      )
    );

    const runnerPy = `import ast, builtins as _builtins, io, json, math, os as _host_os, platform, random, sys, time, traceback, types, importlib.util
_t_boot = time.perf_counter()
try:
    import resource as _resource
except Exception:
    _resource = None

WORKSPACE_DIR = ${JSON.stringify(sandboxWorkspaceDir)}
INPUTS_DIR = ${JSON.stringify(sandboxInputsDir)}
OUTPUTS_DIR = ${JSON.stringify(sandboxOutputsDir)}
ENTRYPOINT = ${JSON.stringify(normalizedEntrypoint)}
MAX_OUTPUT_CHARS = ${Math.min(65536, maxOutputBytes)}

ALLOWED_MODULES = {
    'math', 'random', 'time', 'json', 'statistics', 'itertools',
    'functools', 'collections', 'dataclasses', 'typing', 'cProfile',
    'pstats', 'io', 'nna_datasets', 'nna_io', 'numpy', 'torch', 'torch.nn', 'torch.optim'
} | set(${JSON.stringify(localModuleRoots)})

FORBIDDEN_CALLS = {'eval', 'exec', 'compile', 'open', '__import__', 'input', 'breakpoint', 'getattr', 'setattr', 'delattr', 'globals', 'locals', 'vars', 'dir'}
FORBIDDEN_ATTRS = {'__subclasses__', '__globals__', '__code__', '__closure__', '__builtins__', '__mro__', '__bases__', '__class__', '__dict__'}

# Load datasets module before stripping host modules/paths
ds_spec = importlib.util.spec_from_file_location('nna_datasets', ${JSON.stringify(sandboxDatasetsPath)})
nna_datasets = importlib.util.module_from_spec(ds_spec)
ds_spec.loader.exec_module(nna_datasets)
sys.modules['nna_datasets'] = nna_datasets

# Controlled sandbox I/O helper confined strictly to INPUTS_DIR (read-only) and OUTPUTS_DIR (write-only)
nna_io = types.ModuleType('nna_io')
_ALLOWED_OUT_EXTS = {'.json', '.csv', '.txt', '.md', '.py'}
_MAX_SINGLE_OUT_BYTES = 2 * 1024 * 1024

def _safe_list_inputs():
    if not _host_os.path.isdir(INPUTS_DIR):
        return []
    return sorted([f for f in _host_os.listdir(INPUTS_DIR) if not f.startswith('.')])

def _safe_load_mounted_dataset():
    files = _safe_list_inputs()
    if not files:
        return None
    target = _host_os.path.realpath(_host_os.path.join(INPUTS_DIR, files[0]))
    if not target.startswith(_host_os.path.realpath(INPUTS_DIR) + _host_os.sep):
        raise PermissionError('Path escape blocked in inputs/.')
    with _builtins.open(target, 'r', encoding='utf-8') as f:
        raw = f.read()
    if files[0].endswith('.json'):
        return json.loads(raw)
    return raw

def _safe_save_output(filename, data):
    if not isinstance(filename, str) or not filename or '/' in filename or '\\\\' in filename or '..' in filename or '\\x00' in filename:
        raise PermissionError('Output artifact filename must be a flat relative filename inside outputs/.')
    _, ext = _host_os.path.splitext(filename.lower())
    if ext not in _ALLOWED_OUT_EXTS:
        raise ValueError(f"Unsupported output extension '{ext}'. Allowed: {sorted(_ALLOWED_OUT_EXTS)}")
    if isinstance(data, (dict, list)):
        raw_bytes = json.dumps(data, indent=2).encode('utf-8')
    elif isinstance(data, bytes):
        raw_bytes = data
    else:
        raw_bytes = str(data).encode('utf-8')
    if len(raw_bytes) == 0 or len(raw_bytes) > _MAX_SINGLE_OUT_BYTES:
        raise MemoryError('Output artifact exceeds 2MB sandbox limit or is empty.')
    out_real_base = _host_os.path.realpath(OUTPUTS_DIR)
    target = _host_os.path.realpath(_host_os.path.join(out_real_base, filename))
    if not target.startswith(out_real_base + _host_os.sep):
        raise PermissionError('Path traversal blocked in outputs/.')
    with _builtins.open(target, 'wb') as f:
        f.write(raw_bytes)
    return {'filename': filename, 'sizeBytes': len(raw_bytes)}

nna_io.list_inputs = _safe_list_inputs
nna_io.load_mounted_dataset = _safe_load_mounted_dataset
nna_io.save_output = _safe_save_output
sys.modules['nna_io'] = nna_io

numpy_installed = importlib.util.find_spec('numpy') is not None
torch_installed = importlib.util.find_spec('torch') is not None

if _resource is not None:
    try:
        _resource.setrlimit(_resource.RLIMIT_CPU, (${cpuLimitSec}, ${cpuLimitSec + 1}))
        _resource.setrlimit(_resource.RLIMIT_DATA, (${memoryLimitMb} * 1024 * 1024, ${memoryLimitMb} * 1024 * 1024))
        _resource.setrlimit(_resource.RLIMIT_FSIZE, (${diskQuotaMb} * 1024 * 1024, ${diskQuotaMb} * 1024 * 1024))
        soft_nofile, hard_nofile = _resource.getrlimit(_resource.RLIMIT_NOFILE)
        cap_nofile = min(64, hard_nofile) if hard_nofile > 0 else 64
        _resource.setrlimit(_resource.RLIMIT_NOFILE, (cap_nofile, hard_nofile))
    except (ValueError, OSError):
        pass

def validate_ast(source, label='workspace.py'):
    tree = ast.parse(source, filename=label)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split('.')[0]
                if alias.name not in ALLOWED_MODULES and root not in ALLOWED_MODULES:
                    raise PermissionError(f"Blocked module import '{alias.name}' in isolated workspace.")
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ''
            root = mod.split('.')[0]
            if mod not in ALLOWED_MODULES and root not in ALLOWED_MODULES:
                raise PermissionError(f"Blocked module import '{mod}' in isolated workspace.")
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in FORBIDDEN_CALLS:
                raise PermissionError(f"Call to '{node.func.id}()' is disabled in isolated workspace.")
        elif isinstance(node, ast.Attribute):
            if node.attr in FORBIDDEN_ATTRS:
                raise PermissionError(f"Access to restricted attribute '{node.attr}' is disabled.")

_real_import = _builtins.__import__
def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = str(name).split('.')[0]
    if str(name) not in ALLOWED_MODULES and root not in ALLOWED_MODULES:
        raise PermissionError(f"Blocked dynamic module import '{name}' in isolated workspace.")
    return _real_import(name, globals, locals, fromlist, level)

SAFE_BUILTINS = {
    '__build_class__': _builtins.__build_class__,
    '__import__': _safe_import,
    'abs': _builtins.abs,
    'all': _builtins.all,
    'any': _builtins.any,
    'ascii': _builtins.ascii,
    'bin': _builtins.bin,
    'bool': _builtins.bool,
    'bytearray': _builtins.bytearray,
    'bytes': _builtins.bytes,
    'callable': _builtins.callable,
    'chr': _builtins.chr,
    'classmethod': _builtins.classmethod,
    'complex': _builtins.complex,
    'dict': _builtins.dict,
    'divmod': _builtins.divmod,
    'enumerate': _builtins.enumerate,
    'filter': _builtins.filter,
    'float': _builtins.float,
    'format': _builtins.format,
    'frozenset': _builtins.frozenset,
    'hash': _builtins.hash,
    'hex': _builtins.hex,
    'int': _builtins.int,
    'isinstance': _builtins.isinstance,
    'issubclass': _builtins.issubclass,
    'iter': _builtins.iter,
    'len': _builtins.len,
    'list': _builtins.list,
    'map': _builtins.map,
    'max': _builtins.max,
    'min': _builtins.min,
    'next': _builtins.next,
    'object': _builtins.object,
    'oct': _builtins.oct,
    'ord': _builtins.ord,
    'pow': _builtins.pow,
    'print': _builtins.print,
    'property': _builtins.property,
    'range': _builtins.range,
    'repr': _builtins.repr,
    'reversed': _builtins.reversed,
    'round': _builtins.round,
    'set': _builtins.set,
    'slice': _builtins.slice,
    'sorted': _builtins.sorted,
    'staticmethod': _builtins.staticmethod,
    'str': _builtins.str,
    'sum': _builtins.sum,
    'super': _builtins.super,
    'tuple': _builtins.tuple,
    'type': _builtins.type,
    'zip': _builtins.zip,
    'Exception': _builtins.Exception,
    'ValueError': _builtins.ValueError,
    'ZeroDivisionError': _builtins.ZeroDivisionError,
    'IndexError': _builtins.IndexError,
    'KeyError': _builtins.KeyError,
    'TypeError': _builtins.TypeError,
    'AssertionError': _builtins.AssertionError,
    'RuntimeError': _builtins.RuntimeError,
    'PermissionError': _builtins.PermissionError,
    'ModuleNotFoundError': _builtins.ModuleNotFoundError,
    'ImportError': _builtins.ImportError,
    'StopIteration': _builtins.StopIteration,
    'MemoryError': _builtins.MemoryError,
    'OverflowError': _builtins.OverflowError,
    'NameError': _builtins.NameError,
    'AttributeError': _builtins.AttributeError,
}

def describe_shape(val):
    if isinstance(val, list):
        if len(val) > 0 and isinstance(val[0], list):
            return f"[{len(val)}, {len(val[0])}]"
        return f"[{len(val)}]"
    if isinstance(val, tuple):
        return f"({len(val)},)"
    if isinstance(val, dict):
        return f"dict({len(val)})"
    if isinstance(val, (int, float, bool)):
        return "scalar"
    return type(val).__name__

def format_preview(val):
    try:
        if isinstance(val, float):
            return f"{val:.6g}"
        s = repr(val)
        return s if len(s) <= 140 else s[:137] + "..."
    except Exception:
        return "<unprintable>"

def build_hint(exc_type, exc_msg):
    if exc_type == 'ModuleNotFoundError':
        if 'torch' in exc_msg or 'numpy' in exc_msg:
            return f"{exc_msg} — This isolated worker runs Python {platform.python_version()} stdlib without numpy/torch preinstalled. Use the Pure-Python engine tabs or Export .py for a PyTorch runtime."
    if exc_type == 'ZeroDivisionError':
        return "Division by zero detected. Add a small epsilon (e.g., + 1e-8) to denominators such as Adam's sqrt(v_hat) or normalization."
    if exc_type == 'ValueError' and 'math domain' in exc_msg:
        return "math.log() or math.sqrt() received an out-of-domain input (<= 0). Clamp predicted probabilities to [1e-7, 1 - 1e-7] before computing log loss."
    if exc_type == 'IndexError':
        return "Matrix or layer dimension mismatch indexed past list bounds. Inspect tensor shapes in the Variable Inspector above the crash line."
    if exc_type == 'SyntaxError':
        return "Check indentation, colons, and matching parentheses near the highlighted line."
    if exc_type == 'PermissionError':
        return "Sandbox security policy blocked restricted module, filesystem, or attribute access. Use math, random, collections, statistics, cProfile, nna_datasets, and nna_io."
    if exc_type == 'MemoryError':
        return "Sandbox memory limit exceeded. Reduce tensor dimensions, batch size, or intermediate allocations."
    return "Inspect the captured variables below at the moment of the exception to verify shapes and scalar bounds."

# Validate AST across every Python file in workspace before compiling entrypoint
workspace_real = _host_os.path.realpath(WORKSPACE_DIR)
entry_path = _host_os.path.realpath(_host_os.path.join(workspace_real, ENTRYPOINT))
with _builtins.open(entry_path, 'r', encoding='utf-8') as f:
    user_code = f.read()

extra_sources = []
for root_dir, _, filenames in _host_os.walk(workspace_real):
    for fn in filenames:
        if fn.endswith('.py'):
            full_p = _host_os.path.realpath(_host_os.path.join(root_dir, fn))
            if full_p != entry_path:
                with _builtins.open(full_p, 'r', encoding='utf-8') as ef:
                    extra_sources.append((fn, ef.read()))

# Lock sys.path strictly to workspace_dir
sys.path = [workspace_real]

namespace = {
    '__name__': '__main__',
    '__builtins__': SAFE_BUILTINS,
    'math': math,
    'random': random,
    'time': time,
    'json': json,
    'load_dataset': nna_datasets.load_dataset,
    'nna_io': nna_io,
}

stdout_buf = io.StringIO()
stderr_buf = io.StringIO()
orig_stdout, orig_stderr = sys.stdout, sys.stderr
exc_info = None
resource_exhausted = False
startup_ms = (time.perf_counter() - _t_boot) * 1000.0
t0 = time.perf_counter()

try:
    for mod_name, mod_src in extra_sources:
        validate_ast(mod_src, mod_name)
    validate_ast(user_code, 'workspace.py')
    compiled = compile(user_code, 'workspace.py', 'exec')
    sys.stdout = stdout_buf
    sys.stderr = stderr_buf
    exec(compiled, namespace)
except BaseException as e:
    if isinstance(e, MemoryError):
        resource_exhausted = True
    tb_str = traceback.format_exc()
    line_no = getattr(e, 'lineno', None)
    if line_no is None:
        tb_frames = traceback.extract_tb(e.__traceback__)
        for frame in reversed(tb_frames):
            if frame.filename == 'workspace.py':
                line_no = frame.lineno
                break
    exc_info = {
        'type': type(e).__name__,
        'message': str(e),
        'line': line_no,
        'traceback': tb_str,
        'hint': build_hint(type(e).__name__, str(e)),
    }
finally:
    sys.stdout = orig_stdout
    sys.stderr = orig_stderr

elapsed_ms = (time.perf_counter() - t0) * 1000.0
peak_mem_kb = 0
if _resource is not None:
    try:
        peak_mem_kb = int(_resource.getrusage(_resource.RUSAGE_SELF).ru_maxrss)
    except Exception:
        peak_mem_kb = 0

variables = []
skip_keys = {'__name__', '__builtins__', 'math', 'random', 'time', 'json', 'load_dataset', 'nna_io'}
for k, v in namespace.items():
    if k in skip_keys or k.startswith('_') or callable(v):
        continue
    if type(v).__name__ == 'module':
        continue
    variables.append({
        'name': k,
        'pyType': type(v).__name__,
        'shape': describe_shape(v),
        'sizeBytes': sys.getsizeof(v),
        'preview': format_preview(v),
    })
    if len(variables) >= 40:
        break

plot_history = []
raw_hist = namespace.get('history')
if isinstance(raw_hist, list):
    for idx, item in enumerate(raw_hist[:200]):
        if isinstance(item, dict):
            tl = item.get('train_loss', item.get('loss'))
            vl = item.get('val_loss')
            va = item.get('val_acc')
            if isinstance(tl, (int, float)):
                plot_history.append({
                    'epoch': int(item.get('epoch', idx + 1)),
                    'trainLoss': float(tl),
                    'valLoss': float(vl) if isinstance(vl, (int, float)) else None,
                    'valAcc': float(va) if isinstance(va, (int, float)) else None,
                })
elif isinstance(namespace.get('losses'), list):
    for idx, val in enumerate(namespace['losses'][:200]):
        if isinstance(val, (int, float)):
            plot_history.append({'epoch': idx + 1, 'trainLoss': float(val), 'valLoss': None, 'valAcc': None})

exported_model = None
ms = namespace.get('model_state')
if isinstance(ms, dict) and ('W1' in ms or 'weights' in ms):
    exported_model = ms
elif all(k in namespace for k in ('W1', 'b1', 'W2', 'b2')):
    exported_model = {
        'format': 'nna-python-mlp-v1',
        'activation': str(namespace.get('activation_name', 'tanh')),
        'W1': namespace['W1'],
        'b1': namespace['b1'],
        'W2': namespace['W2'],
        'b2': namespace['b2'],
    }
elif 'weights' in namespace and 'bias' in namespace:
    exported_model = {
        'format': 'nna-python-neuron-v1',
        'weights': namespace['weights'],
        'bias': namespace['bias'],
    }

profile_summary = namespace.get('profile_stats') if isinstance(namespace.get('profile_stats'), dict) else None

stdout_val = stdout_buf.getvalue()[:MAX_OUTPUT_CHARS]
stderr_val = stderr_buf.getvalue()[:8000]

payload = {
    'executionEnvironment': ${JSON.stringify(useDocker ? 'DOCKER ISOLATED CONTAINER WORKER' : `SERVER PYTHON WORKER (${input.policy?.profile.displayName ?? 'Python 3.11.2'})`)},
    'isolationDriver': ${JSON.stringify(useDocker ? 'docker-container' : 'process-sandbox')},
    'pythonVersion': platform.python_version(),
    'numpyInstalled': numpy_installed,
    'torchInstalled': torch_installed,
    'durationMs': round(elapsed_ms, 2),
    'startupMs': round(startup_ms, 2),
    'executionMs': round(elapsed_ms, 2),
    'peakMemoryKb': peak_mem_kb,
    'outputBytes': len(stdout_val.encode('utf-8')) + len(stderr_val.encode('utf-8')),
    'resourceExhausted': resource_exhausted,
    'stdout': stdout_val,
    'stderr': stderr_val,
    'variables': variables,
    'plotHistory': plot_history,
    'exportedModel': exported_model,
    'profileSummary': profile_summary,
    'collectedOutputs': [],
    'exception': exc_info,
}
print(json.dumps(payload, default=str))
`;

    await Promise.all([
      fs.writeFile(datasetsPyPath, datasetHelperPy, 'utf-8'),
      fs.writeFile(runnerPath, runnerPy, 'utf-8'),
    ]);
    // Lock workspace & inputs directories read-only before launch
    await fs.chmod(workspaceDir, 0o555).catch(() => {});
    await fs.chmod(inputsDir, 0o555).catch(() => {});

    const command = useDocker && input.policy ? 'docker' : '/usr/bin/python3';
    const commandArgs =
      useDocker && input.policy
        ? buildHardenedDockerArgs({
            workspaceHostDir: workspaceDir,
            inputsHostDir: inputsDir,
            outputsHostDir: outputsDir,
            runnerHostPath: runnerPath,
            policy: input.policy,
          })
        : ['-I', runnerPath];

    const rawOutput = await new Promise<string>((resolve, reject) => {
      const child = spawn(command, commandArgs, {
        cwd: tmpDir,
        env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1', PYTHONNOUSERSITE: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      let settled = false;

      const killer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(
          Object.assign(new Error(`Python execution timed out (${timeoutMs}ms safety limit).`), {
            terminalState: 'TIMED_OUT',
          })
        );
      }, timeoutMs);

      const cancelFn = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killer);
        child.kill('SIGKILL');
        reject(
          Object.assign(new Error('Python execution job was cancelled.'), {
            terminalState: 'CANCELLED',
          })
        );
      };

      input.onSpawn?.(child, cancelFn);

      child.stdout.on('data', (chunk) => {
        if (stdout.length < 512000) stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 64000) stderr += chunk.toString();
      });
      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(killer);
        reject(err);
      });
      child.on('close', (exitCode, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(killer);
        if (signal === 'SIGXCPU' || signal === 'SIGXFSZ') {
          reject(
            Object.assign(new Error(`Execution terminated by OS resource quota (${signal}).`), {
              terminalState: 'RESOURCE_EXHAUSTED',
            })
          );
          return;
        }
        if (exitCode !== 0 && !stdout.trim()) {
          reject(new Error(sanitizeTerminalOutput(stderr.trim()) || `Python worker exited with code ${exitCode}`));
        } else {
          resolve(stdout.trim());
        }
      });
    });

    const parsed = JSON.parse(rawOutput) as PythonExecutionWorkerPayload;
    parsed.stdout = sanitizeTerminalOutput(parsed.stdout || '');
    parsed.stderr = sanitizeTerminalOutput(parsed.stderr || '');
    if (parsed.exception) {
      parsed.exception.message = sanitizeTerminalOutput(parsed.exception.message || '');
      parsed.exception.traceback = sanitizeTerminalOutput(parsed.exception.traceback || '');
    }

    // Collect & validate output artifacts written safely inside outputs/
    const collectedOutputs: CollectedOutputArtifact[] = [];
    const outputEntries = await fs.readdir(outputsDir).catch(() => [] as string[]);
    let totalCollectedBytes = 0;
    for (const entryName of outputEntries.sort()) {
      if (collectedOutputs.length >= MAX_OUTPUT_ARTIFACTS_PER_JOB) break;
      const candidate = path.resolve(outputsDir, entryName);
      if (!candidate.startsWith(outputsDir + path.sep)) continue;
      const st = await fs.lstat(candidate).catch(() => null);
      if (!st || st.isSymbolicLink() || !st.isFile()) continue;
      const buf = await fs.readFile(candidate);
      const meta = validateCollectedOutputFile(entryName, buf);
      totalCollectedBytes += buf.byteLength;
      if (totalCollectedBytes > MAX_TOTAL_JOB_ARTIFACT_BYTES) {
        throw Object.assign(new Error('Collected output artifacts exceed 5MB job storage limit.'), {
          terminalState: 'RESOURCE_EXHAUSTED',
        });
      }
      collectedOutputs.push({
        filename: meta.safeName,
        mimeType: meta.mimeType,
        kind: meta.kind,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        sizeBytes: buf.byteLength,
        contentBase64: buf.toString('base64'),
      });
    }
    parsed.collectedOutputs = collectedOutputs;

    return parsed;
  } finally {
    if (tmpDir) {
      if (workspaceDir) await fs.chmod(workspaceDir, 0o700).catch(() => {});
      if (inputsDir) await fs.chmod(inputsDir, 0o700).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export async function runParameterizedTrainingWorker(input: PythonTrainWorkerInput) {
  let tmpDir = '';
  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nna-train-'));
    const scriptPath = path.join(tmpDir, 'train_model.py');

    const pythonScript = `import json, math, random, platform, time

start_t = time.perf_counter()
torch_available = False
torch_version = None
try:
    import torch
    torch_available = True
    torch_version = getattr(torch, '__version__', 'installed')
except Exception:
    torch_available = False

dataset_id = ${JSON.stringify(input.dataset)}
hidden = ${input.hiddenUnits}
epochs = ${input.epochs}
lr = ${input.learningRate}
opt_name = ${JSON.stringify(input.optimizer)}
act_name = ${JSON.stringify(input.activation)}
seed = ${input.seed}

rng = random.Random(seed)
data = []
if dataset_id == 'xor':
    for i in range(80):
        x1 = (1.0 if (i % 4) in (1, 3) else 0.0) + rng.uniform(-0.18, 0.18)
        x2 = (1.0 if (i % 4) in (2, 3) else 0.0) + rng.uniform(-0.18, 0.18)
        y = 1.0 if ((i % 4) in (1, 2)) else 0.0
        data.append(([x1 * 2.0 - 1.0, x2 * 2.0 - 1.0], y, 'val' if i % 5 == 0 else 'train'))
elif dataset_id == 'circle':
    for i in range(88):
        angle = (i / 88.0) * 2.0 * math.pi + rng.uniform(-0.08, 0.08)
        is_outer = i % 2 == 0
        r = (1.05 if is_outer else 0.42) + rng.uniform(-0.08, 0.08)
        data.append(([r * math.cos(angle), r * math.sin(angle)], 1.0 if is_outer else 0.0, 'val' if i % 5 == 0 else 'train'))
else:
    for i in range(88):
        cls = i % 2
        ang = ((i // 2) / 44.0) * math.pi
        if cls == 0:
            x1, x2 = math.cos(ang), math.sin(ang)
        else:
            x1, x2 = 1.0 - math.cos(ang), 1.0 - math.sin(ang) - 0.5
        data.append(([x1 + rng.uniform(-0.08, 0.08), x2 + rng.uniform(-0.08, 0.08)], float(cls), 'val' if i % 5 == 0 else 'train'))

train_set = [d for d in data if d[2] == 'train']
val_set = [d for d in data if d[2] == 'val']

def init_weights(fan_in, fan_out):
    scale = math.sqrt(2.0 / fan_in) if act_name == 'relu' else math.sqrt(6.0 / (fan_in + fan_out))
    return [[rng.uniform(-scale, scale) for _ in range(fan_in)] for _ in range(fan_out)]

W1 = init_weights(2, hidden)
b1 = [0.0 for _ in range(hidden)]
W2 = init_weights(hidden, 1)
b2 = [0.0]

mW1 = [[0.0]*2 for _ in range(hidden)]
vW1 = [[0.0]*2 for _ in range(hidden)]
mb1 = [0.0]*hidden
vb1 = [0.0]*hidden
mW2 = [[0.0]*hidden]
vW2 = [[0.0]*hidden]
mb2 = [0.0]
vb2 = [0.0]

def sigmoid(z):
    z = max(-30.0, min(30.0, z))
    return 1.0 / (1.0 + math.exp(-z))

def act_fn(z):
    if act_name == 'relu':
        return z if z > 0.0 else 0.0
    if act_name == 'sigmoid':
        return sigmoid(z)
    return math.tanh(z)

def act_deriv(h):
    if act_name == 'relu':
        return 1.0 if h > 0.0 else 0.0
    if act_name == 'sigmoid':
        return h * (1.0 - h)
    return 1.0 - h * h

def forward(x):
    h = [act_fn(W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i]) for i in range(hidden)]
    z2 = sum(W2[0][i] * h[i] for i in range(hidden)) + b2[0]
    y_hat = sigmoid(z2)
    return h, y_hat

def eval_split(split):
    loss_sum = 0.0
    hits = 0
    for x, y, _ in split:
        _, p = forward(x)
        p_clip = min(1.0 - 1e-7, max(1e-7, p))
        loss_sum += -(y * math.log(p_clip) + (1.0 - y) * math.log(1.0 - p_clip))
        if (1.0 if p >= 0.5 else 0.0) == y:
            hits += 1
    n = max(1, len(split))
    return loss_sum / n, hits / n

history = []
stdout_lines = [
    f"Python {platform.python_version()} isolated worker | torch_available={torch_available}",
    f"Dataset={dataset_id} (train={len(train_set)}, val={len(val_set)}), Arch=[2,{hidden},1] ({act_name}), Opt={opt_name.upper()}, lr={lr}, seed={seed}"
]

step_t = 0
for ep in range(1, epochs + 1):
    step_t += 1
    gW1 = [[0.0, 0.0] for _ in range(hidden)]
    gb1 = [0.0]*hidden
    gW2 = [[0.0]*hidden]
    gb2 = [0.0]
    n_tr = max(1, len(train_set))

    for x, y, _ in train_set:
        h, p = forward(x)
        dz2 = (p - y) / n_tr
        gb2[0] += dz2
        for i in range(hidden):
            gW2[0][i] += dz2 * h[i]
            dh = dz2 * W2[0][i]
            dz1 = dh * act_deriv(h[i])
            gb1[i] += dz1
            gW1[i][0] += dz1 * x[0]
            gW1[i][1] += dz1 * x[1]

    if opt_name == 'adam':
        b1_corr = 1.0 - (0.9 ** step_t)
        b2_corr = 1.0 - (0.999 ** step_t)
        for i in range(hidden):
            for j in range(2):
                mW1[i][j] = 0.9 * mW1[i][j] + 0.1 * gW1[i][j]
                vW1[i][j] = 0.999 * vW1[i][j] + 0.001 * (gW1[i][j] ** 2)
                W1[i][j] -= lr * (mW1[i][j] / b1_corr) / (math.sqrt(vW1[i][j] / b2_corr) + 1e-8)
            mb1[i] = 0.9 * mb1[i] + 0.1 * gb1[i]
            vb1[i] = 0.999 * vb1[i] + 0.001 * (gb1[i] ** 2)
            b1[i] -= lr * (mb1[i] / b1_corr) / (math.sqrt(vb1[i] / b2_corr) + 1e-8)
            mW2[0][i] = 0.9 * mW2[0][i] + 0.1 * gW2[0][i]
            vW2[0][i] = 0.999 * vW2[0][i] + 0.001 * (gW2[0][i] ** 2)
            W2[0][i] -= lr * (mW2[0][i] / b1_corr) / (math.sqrt(vW2[0][i] / b2_corr) + 1e-8)
        mb2[0] = 0.9 * mb2[0] + 0.1 * gb2[0]
        vb2[0] = 0.999 * vb2[0] + 0.001 * (gb2[0] ** 2)
        b2[0] -= lr * (mb2[0] / b1_corr) / (math.sqrt(vb2[0] / b2_corr) + 1e-8)
    else:
        for i in range(hidden):
            W1[i][0] -= lr * gW1[i][0]
            W1[i][1] -= lr * gW1[i][1]
            b1[i] -= lr * gb1[i]
            W2[0][i] -= lr * gW2[0][i]
        b2[0] -= lr * gb2[0]

    tr_loss, tr_acc = eval_split(train_set)
    va_loss, va_acc = eval_split(val_set)
    if ep in (1, max(2, epochs // 4), max(3, epochs // 2), epochs):
        stdout_lines.append(f"Epoch {ep:03d}/{epochs:03d} | train_loss={tr_loss:.4f} | val_loss={va_loss:.4f} | val_acc={va_acc*100:.1f}%")
    history.append({"epoch": ep, "trainLoss": round(tr_loss, 5), "valLoss": round(va_loss, 5), "valAcc": round(va_acc, 4)})

duration_ms = (time.perf_counter() - start_t) * 1000.0
tr_loss, tr_acc = eval_split(train_set)
va_loss, va_acc = eval_split(val_set)
param_count = (2 * hidden + hidden) + (hidden * 1 + 1)

result = {
    "executionEnvironment": "SERVER PYTHON EXECUTION",
    "pythonVersion": platform.python_version(),
    "torchAvailable": torch_available,
    "torchVersion": torch_version,
    "runtimeNote": (
        f"PyTorch {torch_version} runtime" if torch_available
        else f"Python {platform.python_version()} stdlib autograd trainer (PyTorch not installed in container — PyTorch nn.Module exported alongside)"
    ),
    "dataset": dataset_id,
    "architecture": [2, hidden, 1],
    "activation": act_name,
    "paramCount": param_count,
    "optimizer": opt_name,
    "learningRate": lr,
    "epochs": epochs,
    "seed": seed,
    "durationMs": round(duration_ms, 2),
    "finalTrainLoss": round(tr_loss, 5),
    "finalValLoss": round(va_loss, 5),
    "finalTrainAcc": round(tr_acc, 4),
    "finalValAcc": round(va_acc, 4),
    "history": history,
    "stdout": "\\n".join(stdout_lines),
    "checkpoint": {
        "format": "nna-python-checkpoint-v1",
        "arch": [2, hidden, 1],
        "activation": act_name,
        "seed": seed,
        "W1": [[round(v, 5) for v in row] for row in W1],
        "b1": [round(v, 5) for v in b1],
        "W2": [[round(v, 5) for v in W2[0]]],
        "b2": [round(b2[0], 5)],
    }
}
print(json.dumps(result))
`;
    await fs.writeFile(scriptPath, pythonScript, 'utf-8');

    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn('/usr/bin/python3', ['-I', scriptPath], {
        cwd: tmpDir,
        env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      const killer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Python training execution timed out (10s limit).'));
      }, 10000);

      child.stdout.on('data', (chunk) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk) => (stderr += chunk.toString()));
      child.on('error', (err) => {
        clearTimeout(killer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(killer);
        if (code !== 0) reject(new Error(stderr.trim() || `Python exited with code ${code}`));
        else resolve(stdout.trim());
      });
    });

    return JSON.parse(output);
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
