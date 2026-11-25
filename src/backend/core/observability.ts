import { db, isDatabaseConfigured } from '../../db/index.ts';
import { auditEvents } from '../../db/schema.ts';
import { redactLogPayload } from './runtimeConfig.ts';

export interface AuditRecordInput {
  userId?: number | null;
  correlationId: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  metadata?: Record<string, unknown>;
}

interface HttpMetricPoint {
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  timestamp: string;
}

export interface StructuredLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  context: Record<string, unknown>;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

class ObservabilityRegistry {
  private totalRequests = 0;
  private totalErrors = 0;
  private latencySumMs = 0;
  private jobsSubmitted = 0;
  private jobsCompleted = 0;
  private jobsFailed = 0;
  private jobsTimedOut = 0;
  private jobsCancelled = 0;
  private activeWorkers = 0;
  private queueDepth = 0;
  private readonly recentRequests: HttpMetricPoint[] = [];
  private readonly recentAuditEvents: Array<AuditRecordInput & { createdAt: string }> = [];
  private readonly recentStructuredLogs: StructuredLogEntry[] = [];

  recordHttpRequest(method: string, path: string, status: number, latencyMs: number) {
    this.totalRequests += 1;
    this.latencySumMs += latencyMs;
    if (status >= 500) {
      this.totalErrors += 1;
    }
    this.recentRequests.unshift({
      method,
      path,
      status,
      latencyMs,
      timestamp: new Date().toISOString(),
    });
    if (this.recentRequests.length > 200) {
      this.recentRequests.pop();
    }
  }

  recordJobQueued() {
    this.jobsSubmitted += 1;
  }

  setWorkerLoad(activeWorkers: number, queueDepth: number) {
    this.activeWorkers = activeWorkers;
    this.queueDepth = queueDepth;
  }

  recordJobOutcome(state: string) {
    if (state === 'COMPLETED') this.jobsCompleted += 1;
    else if (state === 'TIMED_OUT') this.jobsTimedOut += 1;
    else if (state === 'CANCELLED') this.jobsCancelled += 1;
    else if (state === 'FAILED' || state === 'REJECTED') this.jobsFailed += 1;
  }

  logStructured(
    level: 'info' | 'warn' | 'error',
    event: string,
    context: Record<string, unknown> = {},
    emitToConsole = false
  ): StructuredLogEntry {
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      event,
      context: redactLogPayload(context),
    };
    this.recentStructuredLogs.unshift(entry);
    if (this.recentStructuredLogs.length > 150) {
      this.recentStructuredLogs.pop();
    }
    if (emitToConsole) {
      const line = JSON.stringify(entry);
      if (level === 'error') console.error(line);
      else if (level === 'warn') console.warn(line);
      else console.log(line);
    }
    return entry;
  }

  getStructuredLogs(limit = 50): StructuredLogEntry[] {
    return this.recentStructuredLogs.slice(0, Math.max(1, Math.min(150, limit)));
  }

  async recordAuditEvent(input: AuditRecordInput): Promise<void> {
    const entry = {
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.recentAuditEvents.unshift(entry);
    if (this.recentAuditEvents.length > 100) {
      this.recentAuditEvents.pop();
    }

    if (isDatabaseConfigured()) {
      try {
        await db.insert(auditEvents).values({
          userId: input.userId ?? null,
          correlationId: input.correlationId,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId ?? null,
          outcome: input.outcome,
          metadataJson: input.metadata ?? {},
        });
      } catch (err) {
        // Never crash primary flow if audit write fails
        console.error('[audit_events] failed to persist audit event:', err);
      }
    }
  }

  getSnapshot() {
    const sortedLatencies = this.recentRequests
      .map((r) => r.latencyMs)
      .sort((a, b) => a - b);

    return {
      http: {
        totalRequests: this.totalRequests,
        totalServerErrors: this.totalErrors,
        averageLatencyMs:
          this.totalRequests > 0 ? Number((this.latencySumMs / this.totalRequests).toFixed(2)) : 0,
        latencyPercentilesMs: {
          p50: percentile(sortedLatencies, 50),
          p95: percentile(sortedLatencies, 95),
          p99: percentile(sortedLatencies, 99),
        },
        recentRequests: this.recentRequests.slice(0, 20),
      },
      execution: {
        activeWorkers: this.activeWorkers,
        queueDepth: this.queueDepth,
        jobsSubmitted: this.jobsSubmitted,
        jobsCompleted: this.jobsCompleted,
        jobsFailed: this.jobsFailed,
        jobsTimedOut: this.jobsTimedOut,
        jobsCancelled: this.jobsCancelled,
      },
      auditCountBuffered: this.recentAuditEvents.length,
      structuredLogsBuffered: this.recentStructuredLogs.length,
    };
  }
}

export const observability = new ObservabilityRegistry();

