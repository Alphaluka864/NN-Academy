import { desc } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { auditEvents, executionJobs } from '../../db/schema.ts';
import { UserRecord, listAllUsers, updateUserAccountStatus } from '../../db/users.ts';
import { domainEvents } from '../core/events.ts';
import { InfrastructureError, NotFoundError } from '../core/errors.ts';
import { observability } from '../core/observability.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { probePythonCapabilities } from '../execution/workerRunner.ts';

export async function adminListUsers(limit = 50) {
  if (!isDatabaseConfigured()) {
    return [];
  }
  try {
    const rows = await listAllUsers(limit);
    return rows.map((u) => ({
      id: u.id,
      publicId: u.publicId,
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      status: u.status ?? 'ACTIVE',
      createdAt: u.createdAt.toISOString(),
    }));
  } catch {
    throw new InfrastructureError('Unable to retrieve users list.', 503);
  }
}

export async function adminUpdateUserStatus(
  userId: number,
  status: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DISABLED'
) {
  if (!isDatabaseConfigured()) {
    throw new NotFoundError('User management requires database persistence.');
  }
  const updated = await updateUserAccountStatus(userId, status);
  if (!updated) throw new NotFoundError('User not found.');
  return {
    id: updated.id,
    uid: updated.uid,
    email: updated.email,
    role: updated.role,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function adminListExecutionJobs(jobManager: ExecutionJobManager, limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured()) {
    return jobManager.listJobs(null, 'admin', safeLimit);
  }
  try {
    const rows = await db
      .select()
      .from(executionJobs)
      .orderBy(desc(executionJobs.submittedAt))
      .limit(safeLimit);
    return {
      jobs: rows.map((r) => ({
        jobId: r.jobId,
        userId: r.userId,
        correlationId: r.correlationId,
        executionType: r.executionType,
        datasetId: r.datasetId,
        state: r.state,
        durationMs: r.durationMs,
        exitStatus: r.exitStatus,
        errorCategory: r.errorCategory,
        submittedAt: r.submittedAt.toISOString(),
        endedAt: r.endedAt?.toISOString() ?? null,
      })),
    };
  } catch {
    throw new InfrastructureError('Unable to query execution jobs.', 503);
  }
}

export async function adminListAuditEvents(limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured()) {
    return [];
  }
  try {
    const rows = await db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(safeLimit);
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      correlationId: r.correlationId,
      action: r.action,
      resourceType: r.resourceType,
      resourceId: r.resourceId,
      outcome: r.outcome,
      metadata: r.metadataJson ?? {},
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    throw new InfrastructureError('Unable to list audit events.', 503);
  }
}

export async function adminGetSystemHealth(requester: UserRecord) {
  const caps = await probePythonCapabilities();
  return {
    status: 'HEALTHY',
    checkedByRole: requester.role,
    databaseConfigured: isDatabaseConfigured(),
    metrics: observability.getSnapshot(),
    workerCapabilities: caps,
    recentDomainEventsCount: domainEvents.getRecentEvents(50).length,
  };
}
