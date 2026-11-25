import { stableSoftmaxVector } from './activations';
import { assertFiniteValues } from './tensor';
import { SimLossType, SimulationEngineError } from './types';

export interface SimLossSpec {
  id: SimLossType;
  name: string;
  inputKind: 'logits' | 'probabilities' | 'continuous';
  formula: string;
  derivativeFormula: string;
  computeBatch: (
    predictions: number[][],
    targets: number[][],
    options?: { delta?: number; strictProbabilities?: boolean }
  ) => { loss: number; gradients: number[][] };
}

const EPS = 1e-7;

function validateLossBatch(
  predictions: number[][],
  targets: number[][],
  lossId: SimLossType
): { batchSize: number; dim: number } {
  if (!Array.isArray(predictions) || !Array.isArray(targets) || predictions.length === 0) {
    throw new SimulationEngineError(
      'INVALID_LOSS_INPUT',
      `Loss '${lossId}' requires non-empty prediction and target batches.`,
      { operationId: `loss:${lossId}` }
    );
  }
  if (predictions.length !== targets.length) {
    throw new SimulationEngineError(
      'INVALID_LOSS_INPUT',
      `Batch size mismatch in '${lossId}': predictions=${predictions.length}, targets=${targets.length}.`,
      { expectedShape: [targets.length], actualShape: [predictions.length], operationId: `loss:${lossId}` }
    );
  }
  const dim = predictions[0]?.length ?? 0;
  if (dim === 0) {
    throw new SimulationEngineError(
      'INVALID_LOSS_INPUT',
      `Loss '${lossId}' predictions cannot be empty vectors.`,
      { operationId: `loss:${lossId}` }
    );
  }
  for (let b = 0; b < predictions.length; b++) {
    if (predictions[b].length !== dim || targets[b].length !== dim) {
      throw new SimulationEngineError(
        'INVALID_LOSS_INPUT',
        `Vector dimension mismatch at sample ${b} in '${lossId}': pred[${predictions[b].length}] vs target[${targets[b].length}] (expected ${dim}).`,
        { operationId: `loss:${lossId}` }
      );
    }
    assertFiniteValues(predictions[b], `loss_pred[${b}]`, `loss:${lossId}`);
    assertFiniteValues(targets[b], `loss_target[${b}]`, `loss:${lossId}`);
  }
  return { batchSize: predictions.length, dim };
}

export const SIM_LOSSES: Record<SimLossType, SimLossSpec> = {
  mse: {
    id: 'mse',
    name: 'Mean Squared Error (MSE)',
    inputKind: 'continuous',
    formula: 'L = (1/N) Σ (ŷ - y)²',
    derivativeFormula: '∂L/∂ŷ = (2/N)(ŷ - y)',
    computeBatch: (predictions, targets) => {
      const { batchSize, dim } = validateLossBatch(predictions, targets, 'mse');
      const totalElems = batchSize * dim;
      let sumSq = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const rowG = new Array<number>(dim);
        for (let i = 0; i < dim; i++) {
          const diff = predictions[b][i] - targets[b][i];
          sumSq += diff * diff;
          rowG[i] = (2 * diff) / totalElems;
        }
        gradients.push(rowG);
      }
      return { loss: sumSq / totalElems, gradients };
    },
  },
  mae: {
    id: 'mae',
    name: 'Mean Absolute Error (MAE)',
    inputKind: 'continuous',
    formula: 'L = (1/N) Σ |ŷ - y|',
    derivativeFormula: '∂L/∂ŷ = (1/N) sign(ŷ - y)',
    computeBatch: (predictions, targets) => {
      const { batchSize, dim } = validateLossBatch(predictions, targets, 'mae');
      const totalElems = batchSize * dim;
      let sumAbs = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const rowG = new Array<number>(dim);
        for (let i = 0; i < dim; i++) {
          const diff = predictions[b][i] - targets[b][i];
          sumAbs += Math.abs(diff);
          rowG[i] = Math.abs(diff) < 1e-12 ? 0 : (diff > 0 ? 1 : -1) / totalElems;
        }
        gradients.push(rowG);
      }
      return { loss: sumAbs / totalElems, gradients };
    },
  },
  bce: {
    id: 'bce',
    name: 'Binary Cross-Entropy (Probabilities)',
    inputKind: 'probabilities',
    formula: 'L = -(1/N) Σ [y·ln(p) + (1-y)·ln(1-p)]',
    derivativeFormula: '∂L/∂p = (1/N)(p - y) / [p(1 - p)]',
    computeBatch: (predictions, targets, options) => {
      const { batchSize, dim } = validateLossBatch(predictions, targets, 'bce');
      const totalElems = batchSize * dim;
      let sumLoss = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const rowG = new Array<number>(dim);
        for (let i = 0; i < dim; i++) {
          const rawP = predictions[b][i];
          if (options?.strictProbabilities && (rawP < 0 || rawP > 1)) {
            throw new SimulationEngineError(
              'INVALID_LOSS_INPUT',
              `BCE expects probabilities in [0, 1], received ${rawP}. Use 'bce_logits' for unbounded logits.`,
              { operationId: 'loss:bce' }
            );
          }
          const p = Math.max(EPS, Math.min(1 - EPS, rawP));
          const y = targets[b][i];
          sumLoss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
          rowG[i] = ((p - y) / (p * (1 - p))) / totalElems;
        }
        gradients.push(rowG);
      }
      return { loss: sumLoss / totalElems, gradients };
    },
  },
  bce_logits: {
    id: 'bce_logits',
    name: 'BCE With Logits (Stable)',
    inputKind: 'logits',
    formula: 'L = max(z,0) - z·y + ln(1 + e^(-|z|))',
    derivativeFormula: '∂L/∂z = (σ(z) - y) / N',
    computeBatch: (predictions, targets) => {
      const { batchSize, dim } = validateLossBatch(predictions, targets, 'bce_logits');
      const totalElems = batchSize * dim;
      let sumLoss = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const rowG = new Array<number>(dim);
        for (let i = 0; i < dim; i++) {
          const z = predictions[b][i];
          const y = targets[b][i];
          const sig = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
          const stable = Math.max(z, 0) - z * y + Math.log1p(Math.exp(-Math.abs(z)));
          sumLoss += stable;
          rowG[i] = (sig - y) / totalElems;
        }
        gradients.push(rowG);
      }
      return { loss: sumLoss / totalElems, gradients };
    },
  },
  categorical_cross_entropy: {
    id: 'categorical_cross_entropy',
    name: 'Categorical Cross-Entropy (Probabilities)',
    inputKind: 'probabilities',
    formula: 'L = -(1/B) Σ_b Σ_c y_{b,c} · ln(p_{b,c})',
    derivativeFormula: '∂L/∂p_{b,c} = -y_{b,c} / (B · p_{b,c})',
    computeBatch: (predictions, targets, options) => {
      const { batchSize, dim } = validateLossBatch(
        predictions,
        targets,
        'categorical_cross_entropy'
      );
      let sumLoss = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const probSum = predictions[b].reduce((acc, v) => acc + v, 0);
        if (options?.strictProbabilities) {
          if (
            predictions[b].some((v) => v < 0 || v > 1) ||
            Math.abs(probSum - 1) > 1e-2
          ) {
            throw new SimulationEngineError(
              'INVALID_LOSS_INPUT',
              `Categorical cross-entropy requires a valid probability distribution summing to 1 (got sum=${probSum.toFixed(4)}).`,
              { operationId: 'loss:categorical_cross_entropy' }
            );
          }
        }
        const rowG = new Array<number>(dim);
        for (let c = 0; c < dim; c++) {
          const p = Math.max(EPS, Math.min(1 - EPS, predictions[b][c]));
          const y = targets[b][c];
          if (y > 0) {
            sumLoss += -y * Math.log(p);
          }
          rowG[c] = -(y / p) / batchSize;
        }
        gradients.push(rowG);
      }
      return { loss: sumLoss / batchSize, gradients };
    },
  },
  softmax_cross_entropy: {
    id: 'softmax_cross_entropy',
    name: 'Softmax + Cross-Entropy (Log-Sum-Exp)',
    inputKind: 'logits',
    formula: 'L = logsumexp(z) - Σ_c y_c·z_c',
    derivativeFormula: '∂L/∂z_c = (softmax(z)_c - y_c) / B',
    computeBatch: (predictions, targets) => {
      const { batchSize, dim } = validateLossBatch(
        predictions,
        targets,
        'softmax_cross_entropy'
      );
      let sumLoss = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const z = predictions[b];
        const y = targets[b];
        const maxZ = Math.max(...z);
        const logSumExp =
          maxZ + Math.log(z.reduce((acc, zi) => acc + Math.exp(zi - maxZ), 0));
        const probs = stableSoftmaxVector(z);
        let targetDot = 0;
        for (let c = 0; c < dim; c++) {
          targetDot += y[c] * z[c];
        }
        const ySum = y.reduce((acc, v) => acc + v, 0);
        sumLoss += ySum * logSumExp - targetDot;
        gradients.push(probs.map((p, c) => (p - y[c]) / batchSize));
      }
      return { loss: sumLoss / batchSize, gradients };
    },
  },
  huber: {
    id: 'huber',
    name: 'Huber Loss (Smooth L1)',
    inputKind: 'continuous',
    formula: 'L = ½(ŷ-y)² if |ŷ-y|≤δ else δ(|ŷ-y|-½δ)',
    derivativeFormula: '∂L/∂ŷ = (ŷ-y)/N or δ·sign(ŷ-y)/N',
    computeBatch: (predictions, targets, options) => {
      const { batchSize, dim } = validateLossBatch(predictions, targets, 'huber');
      const delta = options?.delta ?? 0.5;
      const totalElems = batchSize * dim;
      let sumLoss = 0;
      const gradients: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const rowG = new Array<number>(dim);
        for (let i = 0; i < dim; i++) {
          const diff = predictions[b][i] - targets[b][i];
          const absD = Math.abs(diff);
          if (absD <= delta) {
            sumLoss += 0.5 * diff * diff;
            rowG[i] = diff / totalElems;
          } else {
            sumLoss += delta * (absD - 0.5 * delta);
            rowG[i] = (delta * (diff > 0 ? 1 : -1)) / totalElems;
          }
        }
        gradients.push(rowG);
      }
      return { loss: sumLoss / totalElems, gradients };
    },
  },
};

export function computeLossWithGradients(
  lossType: SimLossType,
  predictions: number[][],
  targets: number[][],
  options?: { delta?: number; strictProbabilities?: boolean }
): { loss: number; gradients: number[][]; inputKind: 'logits' | 'probabilities' | 'continuous' } {
  const spec = SIM_LOSSES[lossType];
  if (!spec) {
    throw new SimulationEngineError(
      'UNSUPPORTED_OPERATION',
      `Unsupported loss function '${lossType}'.`,
      { operationId: `loss:${lossType}` }
    );
  }
  const { loss, gradients } = spec.computeBatch(predictions, targets, options);
  return { loss, gradients, inputKind: spec.inputKind };
}
