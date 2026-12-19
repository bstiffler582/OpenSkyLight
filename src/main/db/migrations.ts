import type DatabaseType from 'better-sqlite3'

/**
 * Hand-rolled migrations driven by PRAGMA user_version so the SQL ships inside the
 * bundled main process (no migration folder to package). Append new entries only —
 * never edit an existing one once released.
 */
export const MIGRATIONS: string[] = [
  // 001 — initial schema
  `
  CREATE TABLE people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'child',
    avatar_path TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE google_accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    refresh_token_enc BLOB,
    scopes TEXT,
    connected_at TEXT,
    last_refresh_error TEXT
  );

  CREATE TABLE calendars (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'local',
    google_account_id TEXT REFERENCES google_accounts(id),
    google_calendar_id TEXT,
    ics_url TEXT,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#0091FF',
    read_only INTEGER NOT NULL DEFAULT 0,
    visible INTEGER NOT NULL DEFAULT 1,
    sync_token TEXT,
    ics_etag TEXT,
    ics_last_modified TEXT,
    last_synced_at TEXT,
    sync_error TEXT,
    deleted_at TEXT
  );

  CREATE TABLE events (
    id TEXT PRIMARY KEY,
    calendar_id TEXT NOT NULL REFERENCES calendars(id),
    provider_event_id TEXT,
    etag TEXT,
    ical_uid TEXT,
    title TEXT NOT NULL DEFAULT '',
    description TEXT,
    location TEXT,
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    tz TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0,
    rrule TEXT,
    rdates TEXT,
    exdates TEXT,
    recurring_event_id TEXT,
    original_start_at TEXT,
    status TEXT NOT NULL DEFAULT 'confirmed',
    dirty INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    remote_updated_at TEXT
  );
  CREATE INDEX idx_events_calendar_start ON events(calendar_id, start_at);
  CREATE INDEX idx_events_provider ON events(provider_event_id);
  CREATE INDEX idx_events_master ON events(recurring_event_id);

  CREATE TABLE event_people (
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (event_id, person_id)
  );

  CREATE TABLE sync_outbox (
    id TEXT PRIMARY KEY,
    entity TEXT NOT NULL DEFAULT 'event',
    entity_id TEXT NOT NULL,
    op TEXT NOT NULL,
    payload TEXT NOT NULL,
    base_etag TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE chores (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    icon TEXT,
    person_id TEXT REFERENCES people(id),
    stars_value INTEGER NOT NULL DEFAULT 1,
    schedule_rrule TEXT,
    due_date TEXT,
    routine TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE chore_completions (
    id TEXT PRIMARY KEY,
    chore_id TEXT NOT NULL REFERENCES chores(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    due_date TEXT NOT NULL,
    completed_at TEXT NOT NULL,
    stars_awarded INTEGER NOT NULL DEFAULT 0,
    UNIQUE (chore_id, due_date)
  );
  CREATE INDEX idx_completions_chore_date ON chore_completions(chore_id, due_date);

  CREATE TABLE star_ledger (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id),
    delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE rewards (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    icon TEXT,
    cost_stars INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );

  CREATE TABLE reward_redemptions (
    id TEXT PRIMARY KEY,
    reward_id TEXT NOT NULL REFERENCES rewards(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    stars_spent INTEGER NOT NULL,
    redeemed_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
  );

  CREATE TABLE lists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#0091FF',
    kind TEXT NOT NULL DEFAULT 'custom',
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );

  CREATE TABLE list_items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id),
    text TEXT NOT NULL,
    checked INTEGER NOT NULL DEFAULT 0,
    checked_at TEXT,
    person_id TEXT REFERENCES people(id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE recipes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    ingredients TEXT,
    instructions TEXT,
    image_path TEXT,
    tags TEXT,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE meal_slots (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    recipe_id TEXT REFERENCES recipes(id),
    free_text TEXT,
    UNIQUE (date, slot)
  );
  CREATE INDEX idx_meal_slots_date ON meal_slots(date);

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 002 — meals become a recurring weekly plan keyed by weekday instead of date.
  // Carry over existing entries, keeping the latest-dated one per (weekday, slot).
  `
  CREATE TABLE weekly_meals (
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    slot TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (weekday, slot)
  );

  INSERT INTO weekly_meals (weekday, slot, text)
  SELECT weekday, slot, text FROM (
    SELECT
      CAST(strftime('%w', date) AS INTEGER) AS weekday,
      slot,
      trim(free_text) AS text,
      ROW_NUMBER() OVER (
        PARTITION BY CAST(strftime('%w', date) AS INTEGER), slot
        ORDER BY date DESC
      ) AS rn
    FROM meal_slots
    WHERE free_text IS NOT NULL AND trim(free_text) <> ''
  )
  WHERE rn = 1;

  DROP INDEX idx_meal_slots_date;
  DROP TABLE meal_slots;
  `,
  // 003 — optional birthday per person (YYYY-MM-DD, or --MM-DD without a year)
  `
  ALTER TABLE people ADD COLUMN birthday TEXT;
  `,
  // 004 — star charts: behaviors counted toward a goal that pays stars all at
  // once. A chart has one open round (reset_at IS NULL); goal and stars_awarded
  // are copied onto the round when it fills.
  `
  CREATE TABLE star_charts (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id),
    title TEXT NOT NULL,
    goal INTEGER NOT NULL,
    stars_award INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE star_chart_rounds (
    id TEXT PRIMARY KEY,
    chart_id TEXT NOT NULL REFERENCES star_charts(id),
    started_at TEXT NOT NULL,
    filled_at TEXT,
    goal INTEGER,
    stars_awarded INTEGER,
    reset_at TEXT
  );
  CREATE UNIQUE INDEX idx_star_chart_open_round ON star_chart_rounds(chart_id) WHERE reset_at IS NULL;

  CREATE TABLE star_chart_marks (
    id TEXT PRIMARY KEY,
    round_id TEXT NOT NULL REFERENCES star_chart_rounds(id),
    marked_at TEXT NOT NULL
  );
  CREATE INDEX idx_star_chart_marks_round ON star_chart_marks(round_id);
  `,
  // 005 — each star chart mark now earns a star, with stars_award as a bonus on
  // top when the chart fills. Pay the marks already on charts in progress; a
  // chart that is full was paid under the old rule.
  `
  INSERT INTO star_ledger (id, person_id, delta, reason, ref_id, created_at)
  SELECT lower(hex(randomblob(16))), c.person_id, 1, 'star_chart', m.id, m.marked_at
  FROM star_chart_marks m
  JOIN star_chart_rounds r ON r.id = m.round_id
  JOIN star_charts c ON c.id = r.chart_id
  WHERE r.filled_at IS NULL AND c.deleted_at IS NULL;
  `
]

export function runMigrations(sqlite: DatabaseType.Database): void {
  const current = sqlite.pragma('user_version', { simple: true }) as number
  for (let v = current; v < MIGRATIONS.length; v++) {
    sqlite.transaction(() => {
      sqlite.exec(MIGRATIONS[v])
      sqlite.pragma(`user_version = ${v + 1}`)
    })()
  }
}
