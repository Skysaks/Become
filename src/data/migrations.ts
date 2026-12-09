import type { Database } from './db';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

const DIMENSION_CHECK = `('physical','cognitive','discipline','social','career','financial','emotional','lifestyle')`;
const EFFORT_CHECK = `('micro','standard','stretch','milestone')`;

/** Append-only. Never edit a shipped migration; add a new one. No destructive migrations. */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'core schema',
    sql: `
CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('en','fr')),
  timezone TEXT NOT NULL,
  display_name TEXT,
  identity_statement TEXT,
  goals_json TEXT NOT NULL DEFAULT '[]',
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  title TEXT,
  titles_enabled INTEGER NOT NULL DEFAULT 1 CHECK (titles_enabled IN (0,1)),
  confidence INTEGER CHECK (confidence IS NULL OR confidence BETWEEN 1 AND 5),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE preferences (
  profile_id TEXT PRIMARY KEY NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  daily_minutes INTEGER NOT NULL CHECK (daily_minutes BETWEEN 5 AND 120),
  budget_cap_minutes INTEGER NOT NULL CHECK (budget_cap_minutes BETWEEN 5 AND 120),
  core_count INTEGER NOT NULL CHECK (core_count BETWEEN 1 AND 3),
  intensity TEXT NOT NULL CHECK (intensity IN ('gentle','steady','ambitious')),
  selected_dimensions_json TEXT NOT NULL,
  weekdays_json TEXT NOT NULL,
  exclusions_json TEXT NOT NULL DEFAULT '[]',
  reminder_local_time TEXT,
  reduced_motion INTEGER NOT NULL DEFAULT 0 CHECK (reduced_motion IN (0,1)),
  analytics_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (analytics_opt_in IN (0,1)),
  updated_at TEXT NOT NULL
);
CREATE TABLE campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL,
  template_version INTEGER NOT NULL,
  goal_label TEXT,
  start_local_date TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  timezone TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','paused','completed','abandoned')),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  archive_json TEXT
);
CREATE UNIQUE INDEX campaigns_one_open ON campaigns(profile_id) WHERE status IN ('active','paused');
CREATE TABLE campaign_pauses (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  start_local_date TEXT NOT NULL,
  end_local_date TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE campaign_days (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  campaign_day INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('eligible','rest','paused')),
  phase_id TEXT,
  original_budget INTEGER NOT NULL,
  original_required_count INTEGER NOT NULL,
  planned_at TEXT NOT NULL,
  UNIQUE (campaign_id, local_date)
);
CREATE TABLE quests (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  day_id TEXT NOT NULL REFERENCES campaign_days(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL,
  template_version INTEGER NOT NULL,
  occurrence_index INTEGER NOT NULL DEFAULT 0,
  requirement_key TEXT NOT NULL,
  title_json TEXT NOT NULL,
  criterion_json TEXT NOT NULL,
  original_criterion_json TEXT,
  dimension TEXT NOT NULL CHECK (dimension IN ${DIMENSION_CHECK}),
  effort TEXT NOT NULL CHECK (effort IN ${EFFORT_CHECK}),
  minutes INTEGER NOT NULL CHECK (minutes > 0),
  is_core INTEGER NOT NULL CHECK (is_core IN (0,1)),
  kind TEXT NOT NULL DEFAULT 'regular' CHECK (kind IN ('regular','milestone')),
  status TEXT NOT NULL CHECK (status IN ('pending','completed','partial','skipped','rescheduled','expired')),
  adapted INTEGER NOT NULL DEFAULT 0 CHECK (adapted IN (0,1)),
  rescheduled_from TEXT REFERENCES quests(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status_changed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (campaign_id, template_id, day_id, occurrence_index)
);
CREATE INDEX quests_by_day ON quests(campaign_id, day_id, status);
CREATE TABLE completions (
  id TEXT PRIMARY KEY NOT NULL,
  quest_id TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL UNIQUE,
  quality TEXT NOT NULL CHECK (quality IN ('full','partial')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  requested_amount INTEGER NOT NULL CHECK (requested_amount >= 0),
  evidence_kind TEXT NOT NULL DEFAULT 'self_reported',
  note TEXT,
  completed_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  original_local_date TEXT NOT NULL,
  backfilled INTEGER NOT NULL DEFAULT 0 CHECK (backfilled IN (0,1)),
  xp_rule_version INTEGER NOT NULL,
  reversed_at TEXT,
  reversal_operation_id TEXT UNIQUE
);
CREATE UNIQUE INDEX completions_one_active ON completions(quest_id) WHERE reversed_at IS NULL;
CREATE TABLE xp_events (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  quest_id TEXT REFERENCES quests(id) ON DELETE CASCADE,
  completion_id TEXT NOT NULL REFERENCES completions(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL UNIQUE,
  original_local_date TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK (dimension IN ${DIMENSION_CHECK}),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('completion','reversal')),
  rule_version INTEGER NOT NULL,
  tz_offset_minutes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  reverses_event_id TEXT UNIQUE REFERENCES xp_events(id) ON DELETE CASCADE,
  CHECK ((reason = 'completion' AND delta >= 0 AND reverses_event_id IS NULL) OR (reason = 'reversal' AND delta <= 0 AND reverses_event_id IS NOT NULL))
);
CREATE UNIQUE INDEX xp_one_positive_per_completion ON xp_events(completion_id) WHERE reason = 'completion';
CREATE INDEX xp_by_profile_date ON xp_events(profile_id, original_local_date, dimension);
CREATE TABLE focus_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  quest_id TEXT REFERENCES quests(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  accumulated_ms INTEGER NOT NULL DEFAULT 0 CHECK (accumulated_ms >= 0),
  active_since_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('running','paused','finished')),
  local_date TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX focus_one_open ON focus_sessions(profile_id) WHERE status IN ('running','paused');
CREATE TABLE metric_definitions (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  unit TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('higher','lower','neutral')),
  non_negative INTEGER NOT NULL DEFAULT 1 CHECK (non_negative IN (0,1)),
  baseline REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE observations (
  id TEXT PRIMARY KEY NOT NULL,
  metric_id TEXT NOT NULL REFERENCES metric_definitions(id) ON DELETE CASCADE,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  local_date TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('self_reported','device','assessment','artifact')),
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX observations_by_metric ON observations(metric_id, local_date);
CREATE TABLE achievements (
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  first_earned_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('earned','revoked')),
  last_changed_at TEXT NOT NULL,
  revealed_at TEXT,
  PRIMARY KEY (profile_id, achievement_id)
);
CREATE TABLE reviews (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  week_start_local_date TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  obstacles_json TEXT NOT NULL DEFAULT '[]',
  recommendation_rule TEXT NOT NULL,
  recommendation_json TEXT NOT NULL,
  user_decision TEXT NOT NULL CHECK (user_decision IN ('accepted','declined','none')),
  priority_dimension TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (campaign_id, week_start_local_date)
);
CREATE TABLE operations (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: 'comeback prompts and history indexes',
    sql: `
CREATE TABLE comeback_prompts (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  week_start_local_date TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('shown','accepted','dismissed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (campaign_id, week_start_local_date)
);
CREATE INDEX campaign_days_by_date ON campaign_days(campaign_id, local_date, kind);
CREATE INDEX completions_by_date ON completions(original_local_date) WHERE reversed_at IS NULL;
`,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

/** Idempotent: safe to call on every launch. Each migration runs in its own transaction. */
export async function migrate(db: Database, upTo: number = LATEST_SCHEMA_VERSION): Promise<{ from: number; to: number }> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const from = row?.user_version ?? 0;
  if (from > LATEST_SCHEMA_VERSION) {
    throw new Error(`Database schema v${from} is newer than this app (v${LATEST_SCHEMA_VERSION}).`);
  }
  let current = from;
  for (const m of MIGRATIONS) {
    if (m.version <= current || m.version > upTo) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  return { from, to: current };
}
