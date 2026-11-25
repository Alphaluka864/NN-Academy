import {
  SimulationEngineError,
  SimulationResourceLimits,
  SimulationTensor,
  TensorSnapshotRef,
} from './types';

export const DEFAULT_SIMULATION_LIMITS: SimulationResourceLimits = {
  maxLayers: 12,
  maxNeuronsPerLayer: 128,
  maxTotalParameters: 16384,
  maxBatchSize: 256,
  maxTraceOperations: 2500,
  maxEpochs: 500,
};

let tensorCounter = 0;
function nextTensorId(prefix = 't'): string {
  tensorCounter = (tensorCounter + 1) % 1_000_000_000;
  return `${prefix}_${tensorCounter}`;
}

export function assertFiniteValues(
  values: number[],
  context: string,
  operationId?: string,
  layerId?: string
): void {
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'number' || Number.isNaN(v)) {
      throw new SimulationEngineError(
        'NUMERICAL_ERROR',
        `NaN detected in ${context} at flat index ${i}.`,
        { operationId, layerId, field: context }
      );
    }
    if (!Number.isFinite(v)) {
      throw new SimulationEngineError(
        'NUMERICAL_ERROR',
        `${v > 0 ? '+Infinity' : '-Infinity'} overflow detected in ${context} at flat index ${i}.`,
        { operationId, layerId, field: context }
      );
    }
  }
}

export function computeShapeSize(shape: number[]): number {
  if (!Array.isArray(shape) || shape.length === 0) {
    throw new SimulationEngineError('INVALID_TENSOR_SHAPE', 'Tensor shape must be a non-empty array.');
  }
  let prod = 1;
  for (let i = 0; i < shape.length; i++) {
    const d = shape[i];
    if (!Number.isInteger(d) || d < 1) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Invalid tensor dimension ${d} at axis ${i}; dimensions must be positive integers.`,
        { actualShape: shape }
      );
    }
    prod *= d;
  }
  return prod;
}

export function createTensor(
  data: number[],
  shape: number[],
  options?: { id?: string; opName?: string; grad?: number[]; allowNonFinite?: boolean }
): SimulationTensor {
  const expectedSize = computeShapeSize(shape);
  if (data.length !== expectedSize) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Tensor data length (${data.length}) does not match shape [${shape.join(', ')}] (expected ${expectedSize}).`,
      { expectedShape: shape, actualShape: [data.length], operationId: options?.opName }
    );
  }
  if (!options?.allowNonFinite) {
    assertFiniteValues(data, options?.opName ?? 'tensor_create', options?.opName);
  }
  return {
    id: options?.id ?? nextTensorId('ten'),
    data: [...data],
    shape: [...shape],
    dtype: 'float64',
    grad: options?.grad ? [...options.grad] : undefined,
    opName: options?.opName,
  };
}

export function zerosTensor(shape: number[], opName = 'zeros'): SimulationTensor {
  const size = computeShapeSize(shape);
  return {
    id: nextTensorId('ten'),
    data: new Array<number>(size).fill(0),
    shape: [...shape],
    dtype: 'float64',
    opName,
  };
}

export function onesTensor(shape: number[], opName = 'ones'): SimulationTensor {
  const size = computeShapeSize(shape);
  return {
    id: nextTensorId('ten'),
    data: new Array<number>(size).fill(1),
    shape: [...shape],
    dtype: 'float64',
    opName,
  };
}

export function tensorFromVector(values: number[], opName = 'vector'): SimulationTensor {
  return createTensor(values, [values.length], { opName });
}

export function tensorFromMatrix(matrix: number[][], opName = 'matrix'): SimulationTensor {
  if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0]) || matrix[0].length === 0) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      'Matrix must be a non-empty 2D numeric array.',
      { operationId: opName }
    );
  }
  const rows = matrix.length;
  const cols = matrix[0].length;
  const flat: number[] = [];
  for (let r = 0; r < rows; r++) {
    if (!Array.isArray(matrix[r]) || matrix[r].length !== cols) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Ragged matrix at row ${r}: expected ${cols} columns, got ${matrix[r]?.length ?? 0}.`,
        { expectedShape: [rows, cols], operationId: opName }
      );
    }
    for (let c = 0; c < cols; c++) {
      flat.push(matrix[r][c]);
    }
  }
  return createTensor(flat, [rows, cols], { opName });
}

export function tensorToMatrix(tensor: SimulationTensor): number[][] {
  if (tensor.shape.length !== 2) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Cannot convert tensor of rank ${tensor.shape.length} ([${tensor.shape.join(', ')}]) to 2D matrix.`,
      { actualShape: tensor.shape }
    );
  }
  const [rows, cols] = tensor.shape;
  const out: number[][] = [];
  for (let r = 0; r < rows; r++) {
    out.push(tensor.data.slice(r * cols, (r + 1) * cols));
  }
  return out;
}

export function reshapeTensor(tensor: SimulationTensor, newShape: number[]): SimulationTensor {
  const newSize = computeShapeSize(newShape);
  if (newSize !== tensor.data.length) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Cannot reshape tensor [${tensor.shape.join(', ')}] (${tensor.data.length} elements) to [${newShape.join(', ')}] (${newSize} elements).`,
      { expectedShape: newShape, actualShape: tensor.shape }
    );
  }
  return createTensor(tensor.data, newShape, { opName: 'reshape' });
}

export function transposeTensor(tensor: SimulationTensor): SimulationTensor {
  if (tensor.shape.length !== 2) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Transpose requires rank-2 matrix tensor, received shape [${tensor.shape.join(', ')}].`,
      { actualShape: tensor.shape, operationId: 'transpose' }
    );
  }
  const [rows, cols] = tensor.shape;
  const out = new Array<number>(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[c * rows + r] = tensor.data[r * cols + c];
    }
  }
  return createTensor(out, [cols, rows], { opName: 'transpose' });
}

export function dotProduct(a: SimulationTensor, b: SimulationTensor): number {
  if (a.shape.length !== 1 || b.shape.length !== 1) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Dot product requires 1D vectors, got [${a.shape.join(', ')}] and [${b.shape.join(', ')}].`,
      { operationId: 'dot_product' }
    );
  }
  if (a.shape[0] !== b.shape[0]) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Dot product length mismatch: [${a.shape[0]}] vs [${b.shape[0]}].`,
      { expectedShape: a.shape, actualShape: b.shape, operationId: 'dot_product' }
    );
  }
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) {
    sum += a.data[i] * b.data[i];
  }
  assertFiniteValues([sum], 'dot_product', 'dot_product');
  return sum;
}

export function matmul(a: SimulationTensor, b: SimulationTensor): SimulationTensor {
  if (a.shape.length !== 2 || b.shape.length !== 2) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Matrix multiplication requires 2D tensors, got [${a.shape.join(', ')}] and [${b.shape.join(', ')}].`,
      { operationId: 'matmul' }
    );
  }
  const [m, n] = a.shape;
  const [n2, p] = b.shape;
  if (n !== n2) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Matrix multiplication inner dimension mismatch: [${m}, ${n}] × [${n2}, ${p}] (${n} ≠ ${n2}).`,
      { expectedShape: [m, n], actualShape: [n2, p], operationId: 'matmul' }
    );
  }
  const out = new Array<number>(m * p).fill(0);
  for (let i = 0; i < m; i++) {
    const aOffset = i * n;
    const oOffset = i * p;
    for (let k = 0; k < n; k++) {
      const aik = a.data[aOffset + k];
      const bOffset = k * p;
      for (let j = 0; j < p; j++) {
        out[oOffset + j] += aik * b.data[bOffset + j];
      }
    }
  }
  return createTensor(out, [m, p], { opName: 'matmul' });
}

export function matvec(weightMatrix: SimulationTensor, vec: SimulationTensor): SimulationTensor {
  if (weightMatrix.shape.length !== 2 || vec.shape.length !== 1) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `matvec requires [out, in] matrix and [in] vector, got [${weightMatrix.shape.join(', ')}] and [${vec.shape.join(', ')}].`,
      { operationId: 'matvec' }
    );
  }
  const [outNeurons, inNeurons] = weightMatrix.shape;
  if (inNeurons !== vec.shape[0]) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `matvec dimension mismatch: weight matrix expects ${inNeurons} inputs, vector has ${vec.shape[0]}.`,
      { expectedShape: [inNeurons], actualShape: vec.shape, operationId: 'matvec' }
    );
  }
  const out = new Array<number>(outNeurons).fill(0);
  for (let i = 0; i < outNeurons; i++) {
    let sum = 0;
    const rowOff = i * inNeurons;
    for (let j = 0; j < inNeurons; j++) {
      sum += weightMatrix.data[rowOff + j] * vec.data[j];
    }
    out[i] = sum;
  }
  return createTensor(out, [outNeurons], { opName: 'matvec' });
}

export function addTensors(a: SimulationTensor, b: SimulationTensor): SimulationTensor {
  if (a.shape.length !== b.shape.length || a.shape.some((d, idx) => d !== b.shape[idx])) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Tensor addition shape mismatch: [${a.shape.join(', ')}] vs [${b.shape.join(', ')}].`,
      { expectedShape: a.shape, actualShape: b.shape, operationId: 'add' }
    );
  }
  const out = a.data.map((v, idx) => v + b.data[idx]);
  return createTensor(out, a.shape, { opName: 'add' });
}

export function subtractTensors(a: SimulationTensor, b: SimulationTensor): SimulationTensor {
  if (a.shape.length !== b.shape.length || a.shape.some((d, idx) => d !== b.shape[idx])) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Tensor subtraction shape mismatch: [${a.shape.join(', ')}] vs [${b.shape.join(', ')}].`,
      { expectedShape: a.shape, actualShape: b.shape, operationId: 'subtract' }
    );
  }
  const out = a.data.map((v, idx) => v - b.data[idx]);
  return createTensor(out, a.shape, { opName: 'subtract' });
}

export function mulElementwise(a: SimulationTensor, b: SimulationTensor): SimulationTensor {
  if (a.shape.length !== b.shape.length || a.shape.some((d, idx) => d !== b.shape[idx])) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Element-wise multiplication shape mismatch: [${a.shape.join(', ')}] vs [${b.shape.join(', ')}].`,
      { expectedShape: a.shape, actualShape: b.shape, operationId: 'mul_elementwise' }
    );
  }
  const out = a.data.map((v, idx) => v * b.data[idx]);
  return createTensor(out, a.shape, { opName: 'mul_elementwise' });
}

export function scaleTensor(a: SimulationTensor, scalar: number): SimulationTensor {
  assertFiniteValues([scalar], 'scalar', 'scale');
  return createTensor(
    a.data.map((v) => v * scalar),
    a.shape,
    { opName: 'scale' }
  );
}

export function broadcastAddBias(matrix: SimulationTensor, bias: SimulationTensor): SimulationTensor {
  if (matrix.shape.length !== 2 || bias.shape.length !== 1) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Bias broadcasting requires [batch, out] matrix and [out] bias vector, got [${matrix.shape.join(', ')}] and [${bias.shape.join(', ')}].`,
      { operationId: 'bias_add' }
    );
  }
  const [batchSize, outFeatures] = matrix.shape;
  if (bias.shape[0] !== outFeatures) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Bias vector length (${bias.shape[0]}) does not match layer output neurons (${outFeatures}).`,
      { expectedShape: [outFeatures], actualShape: bias.shape, operationId: 'bias_add' }
    );
  }
  const out = new Array<number>(batchSize * outFeatures);
  for (let b = 0; b < batchSize; b++) {
    const off = b * outFeatures;
    for (let j = 0; j < outFeatures; j++) {
      out[off + j] = matrix.data[off + j] + bias.data[j];
    }
  }
  return createTensor(out, [batchSize, outFeatures], { opName: 'bias_add' });
}

export function sumTensor(a: SimulationTensor): number {
  let acc = 0;
  for (const v of a.data) acc += v;
  assertFiniteValues([acc], 'sum_tensor', 'sum');
  return acc;
}

export function meanTensor(a: SimulationTensor): number {
  if (a.data.length === 0) {
    throw new SimulationEngineError('NUMERICAL_ERROR', 'Cannot take mean of empty tensor.', {
      operationId: 'mean',
    });
  }
  return sumTensor(a) / a.data.length;
}

export function l2Norm(values: number[]): number {
  let sq = 0;
  for (const v of values) sq += v * v;
  const n = Math.sqrt(sq);
  assertFiniteValues([n], 'l2_norm', 'l2_norm');
  return n;
}

export function createSnapshotRef(
  refId: string,
  label: string,
  values: number[],
  shape: number[]
): TensorSnapshotRef {
  let min = values.length > 0 ? values[0] : 0;
  let max = values.length > 0 ? values[0] : 0;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    refId,
    label,
    shape: [...shape],
    dtype: 'float64',
    values: [...values],
    min,
    max,
    mean: values.length > 0 ? sum / values.length : 0,
  };
}
