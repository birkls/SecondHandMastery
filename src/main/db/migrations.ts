export interface Migration {
  version: number;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE listings (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price_dkk INTEGER NOT NULL DEFAULT 0,
        condition TEXT NOT NULL DEFAULT 'good',
        brand TEXT,
        color TEXT,
        size TEXT,
        category_path TEXT,
        tags TEXT NOT NULL DEFAULT '[]',
        postal_code TEXT NOT NULL DEFAULT '',
        city TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sold_at TEXT,
        sold_on TEXT
      );

      CREATE TABLE photos (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        file_path TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX idx_photos_listing ON photos(listing_id);

      CREATE TABLE platform_posts (
        listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_posted',
        external_id TEXT,
        url TEXT,
        posted_at TEXT,
        expires_at TEXT,
        last_error TEXT,
        overrides TEXT NOT NULL DEFAULT '{}',
        stats TEXT NOT NULL DEFAULT '{}',
        stats_updated_at TEXT,
        PRIMARY KEY (listing_id, platform)
      );
      CREATE INDEX idx_posts_status ON platform_posts(status);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'info',
        source TEXT NOT NULL,
        message TEXT NOT NULL
      );
      CREATE INDEX idx_activity_ts ON activity(ts DESC);
    `,
  },
];
