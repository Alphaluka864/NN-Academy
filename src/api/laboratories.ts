import { AuthFetchFn, apiRequest } from './client';
import {
  BrowserVsPythonComparisonReport,
  NetworkGraphConfig,
  ParameterManagerState,
} from '../engine/simulation/types';

export interface ForwardPassRequest {
  network: {
    layers: number[];
    activation: string;
    outputActivation?: string;
  };
  inputs: number[];
  weights: Record<string, number[][]>;
  biases?: Record<string, number[]>;
}

export interface ForwardPassResponse {
  executionEnvironment: string;
  output: number[];
  intermediate_values: Record<
    string,
    { shape: [number]; preActivationZ: number[]; activationA: number[]; activationFn: string }
  >;
  calculation_trace: Array<{
    layer: string;
    operation: string;
    inputShape: [number];
    weightShape: [number, number];
    outputShape: [number];
    equation: string;
  }>;
}

export async function runAuthoritativeForwardPass(
  payload: ForwardPassRequest,
  fetcher: AuthFetchFn = fetch
) {
  const res = await apiRequest<ForwardPassResponse>(fetcher, '/api/v1/simulations/forward-pass', {
    method: 'POST',
    json: payload,
  });
  return res.data;
}

export interface ComparePythonSimulationResponse extends BrowserVsPythonComparisonReport {
  pythonVersion: string;
  torchInstalled: boolean;
  numpyInstalled: boolean;
  durationMs: number;
}

export async function compareSimulationWithPython(
  payload: {
    config: NetworkGraphConfig;
    parameters: ParameterManagerState;
    inputs: number[] | number[][];
    atol?: number;
    rtol?: number;
  },
  fetcher: AuthFetchFn = fetch
) {
  const res = await apiRequest<ComparePythonSimulationResponse>(
    fetcher,
    '/api/v1/simulations/compare-python',
    {
      method: 'POST',
      json: payload,
    }
  );
  return res.data;
}

export async function startLabSession(
  authFetch: AuthFetchFn,
  labId: string,
  payload: { learningMode?: string; difficultyLevel?: number; sessionState?: Record<string, unknown> }
) {
  const res = await apiRequest<{ session: Record<string, unknown> }>(
    authFetch,
    `/api/v1/laboratories/${encodeURIComponent(labId)}/sessions`,
    { method: 'POST', json: payload }
  );
  return res.data.session;
}

export async function updateLabSession(
  authFetch: AuthFetchFn,
  sessionId: string,
  patch: {
    learningMode?: string;
    difficultyLevel?: number;
    sessionState?: Record<string, unknown>;
    status?: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  }
) {
  const res = await apiRequest<{ session: Record<string, unknown> }>(
    authFetch,
    `/api/v1/laboratory-sessions/${encodeURIComponent(sessionId)}`,
    { method: 'PATCH', json: patch }
  );
  return res.data.session;
}

export async function completeLabSession(authFetch: AuthFetchFn, sessionId: string) {
  const res = await apiRequest<{ session: Record<string, unknown> }>(
    authFetch,
    `/api/v1/laboratory-sessions/${encodeURIComponent(sessionId)}/complete`,
    { method: 'POST' }
  );
  return res.data.session;
}
