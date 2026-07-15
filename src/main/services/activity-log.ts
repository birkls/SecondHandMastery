import type { ActivityEvent } from '@shared/domain';
import type { ActivityRepo } from '../db/activity-repo';
import type { EventBroadcaster } from '../ipc/broadcaster';

/** Skriver hændelser til DB og pusher dem live til UI'et. */
export class ActivityLog {
  constructor(
    private readonly repo: ActivityRepo,
    private readonly broadcast: EventBroadcaster,
  ) {}

  info(source: string, message: string): void {
    this.emit('info', source, message);
  }

  warn(source: string, message: string): void {
    this.emit('warn', source, message);
  }

  error(source: string, message: string): void {
    this.emit('error', source, message);
  }

  recent(limit: number): ActivityEvent[] {
    return this.repo.recent(limit);
  }

  private emit(level: ActivityEvent['level'], source: string, message: string): void {
    const event = this.repo.add(level, source, message);
    this.broadcast('evt:activity', event);
  }
}
