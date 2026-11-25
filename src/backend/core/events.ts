import { EventEmitter } from 'events';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { domainEventsOutbox } from '../../db/schema.ts';

export type DomainEventType =
  | 'user.registered'
  | 'lesson.completed'
  | 'competency.evidence_recorded'
  | 'laboratory.session_created'
  | 'experiment.completed'
  | 'execution_job.submitted'
  | 'execution_job.started'
  | 'execution_job.completed'
  | 'execution_job.failed'
  | 'execution_job.cancelled'
  | 'artifact.created'
  | 'dataset.version_created'
  | 'model.version_registered'
  | 'experiment_run.created'
  | 'experiment_run.cancelled'
  | 'experiment_run.reproduction_attempted'
  | 'quality.verification_executed'
  | 'operations.smoke_check_executed'
  | 'delivery.loop_verified'
  | 'standards.audit_executed'
  | 'environment.preflight_verified'
  | 'governance.release_verified';

export interface DomainEventEnvelope {
  eventType: DomainEventType;
  aggregateType: string;
  aggregateId: string;
  actorUserId?: number | null;
  correlationId?: string;
  payload?: Record<string, unknown>;
  occurredAt: string;
}

class DomainEventBus extends EventEmitter {
  private readonly recentEvents: DomainEventEnvelope[] = [];

  async publish(input: Omit<DomainEventEnvelope, 'occurredAt'>): Promise<DomainEventEnvelope> {
    const envelope: DomainEventEnvelope = {
      ...input,
      occurredAt: new Date().toISOString(),
    };
    this.recentEvents.unshift(envelope);
    if (this.recentEvents.length > 200) {
      this.recentEvents.pop();
    }
    this.emit(input.eventType, envelope);
    this.emit('*', envelope);

    if (isDatabaseConfigured()) {
      try {
        await db.insert(domainEventsOutbox).values({
          eventType: input.eventType,
          aggregateType: input.aggregateType,
          aggregateId: input.aggregateId,
          actorUserId: input.actorUserId ?? null,
          correlationId: input.correlationId ?? 'system',
          payloadJson: input.payload ?? {},
          status: 'PUBLISHED',
          publishedAt: new Date(),
        });
      } catch (err) {
        console.error('[domain_events_outbox] failed to persist event:', err);
      }
    }

    return envelope;
  }

  getRecentEvents(limit = 50): DomainEventEnvelope[] {
    return this.recentEvents.slice(0, Math.max(1, Math.min(200, limit)));
  }
}

export const domainEvents = new DomainEventBus();
domainEvents.setMaxListeners(100);
