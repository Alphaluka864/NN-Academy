import { QueryClient } from '@tanstack/react-query';

export const academyQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error: unknown) => {
        const status =
          typeof error === 'object' && error !== null && 'status' in error
            ? Number((error as { status?: unknown }).status)
            : 0;
        if (status === 401 || status === 403 || status === 404 || status === 422) {
          return false;
        }
        return failureCount < 1;
      },
    },
    mutations: {
      retry: false,
    },
  },
});

export const ACADEMY_QUERY_KEYS = {
  dashboardOverview: (uid: string | null) => ['academy', 'dashboard', uid ?? 'guest'] as const,
  competencies: (uid: string | null) => ['academy', 'competencies', uid ?? 'guest'] as const,
  executionJobs: (uid: string | null) => ['academy', 'execution-jobs', uid ?? 'guest'] as const,
  recommendations: (uid: string | null) => ['academy', 'recommendations', uid ?? 'guest'] as const,
  experiments: (uid: string | null) => ['academy', 'experiments', uid ?? 'guest'] as const,
  qualityStrategy: () => ['academy', 'quality-strategy'] as const,
  qualityReadiness: (uid: string | null) => ['academy', 'quality-readiness', uid ?? 'guest'] as const,
  operationsArchitecture: () => ['academy', 'operations-architecture'] as const,
  operationsTelemetry: (uid: string | null) => ['academy', 'operations-telemetry', uid ?? 'guest'] as const,
  deliveryPlan: () => ['academy', 'delivery-plan'] as const,
  deliveryReadiness: (uid: string | null) => ['academy', 'delivery-readiness', uid ?? 'guest'] as const,
  standardsOverview: () => ['academy', 'standards-overview'] as const,
  environmentRunbook: () => ['academy', 'environment-runbook'] as const,
  environmentStatus: (uid: string | null) => ['academy', 'environment-status', uid ?? 'guest'] as const,
  governanceOverview: () => ['academy', 'governance-overview'] as const,
  governanceStatus: (uid: string | null) => ['academy', 'governance-status', uid ?? 'guest'] as const,
};
