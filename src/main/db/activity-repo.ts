import type { DatabaseSync } from 'node:sqlite';
import type { ActivityEvent } from '@shared/domain';

interface ActivityRow {
  id: number;
  ts: string;
  level: string;
  source: string;
  message: string;
}

export class ActivityRepo {
  constructor(private readonly db: DatabaseSync) {}

  add(level: ActivityEvent['level'], source: string, message: string): ActivityEvent {
    const ts = new Date().toISOString();
    const result = this.db
      .prepare('INSERT INTO activity (ts, level, source, message) VALUES (?, ?, ?, ?)')
      .run(ts, level, source, message);
    return { id: Number(result.lastInsertRowid), ts, level, source, message };
  }

  recent(limit: number): ActivityEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM activity ORDER BY id DESC LIMIT ?')
      .all(Math.max(1, Math.min(limit, 500))) as unknown as ActivityRow[];
    return rows.map((r) => ({
      id: r.id,
      ts: r.ts,
      level: r.level as ActivityEvent['level'],
      source: r.source,
      message: r.message,
    }));
  }

  /** Beskær loggen så den ikke vokser uendeligt. */
  prune(keep = 2000): void {
    this.db
      .prepare('DELETE FROM activity WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT ?)')
      .run(keep);
  }
}
