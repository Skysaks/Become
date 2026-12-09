import type { CampaignStatus, DayKind, Dimension, Effort, Intensity, Locale, QuestStatus } from '@/domain/types';

export interface ProfileRow {
  id: string;
  locale: Locale;
  timezone: string;
  display_name: string | null;
  identity_statement: string | null;
  goals_json: string;
  theme: 'system' | 'light' | 'dark';
  title: string | null;
  titles_enabled: number;
  confidence: number | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface PreferencesRow {
  profile_id: string;
  daily_minutes: number;
  budget_cap_minutes: number;
  core_count: number;
  intensity: Intensity;
  selected_dimensions_json: string;
  weekdays_json: string;
  exclusions_json: string;
  reminder_local_time: string | null;
  reduced_motion: number;
  analytics_opt_in: number;
  updated_at: string;
}

export interface CampaignRow {
  id: string;
  profile_id: string;
  template_id: string;
  template_version: number;
  goal_label: string | null;
  start_local_date: string;
  duration_days: number;
  timezone: string;
  status: CampaignStatus;
  created_at: string;
  closed_at: string | null;
  archive_json: string | null;
}

export interface PauseRow {
  id: string;
  campaign_id: string;
  start_local_date: string;
  end_local_date: string | null;
  created_at: string;
}

export interface DayRow {
  id: string;
  campaign_id: string;
  local_date: string;
  campaign_day: number;
  kind: DayKind;
  phase_id: string | null;
  original_budget: number;
  original_required_count: number;
  planned_at: string;
}

export interface QuestRow {
  id: string;
  campaign_id: string;
  day_id: string;
  template_id: string;
  template_version: number;
  occurrence_index: number;
  requirement_key: string;
  title_json: string;
  criterion_json: string;
  original_criterion_json: string | null;
  dimension: Dimension;
  effort: Effort;
  minutes: number;
  is_core: number;
  kind: 'regular' | 'milestone';
  status: QuestStatus;
  adapted: number;
  rescheduled_from: string | null;
  sort_order: number;
  status_changed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestWithDateRow extends QuestRow {
  local_date: string;
  day_kind: DayKind;
}

export interface CompletionRow {
  id: string;
  quest_id: string;
  operation_id: string;
  quality: 'full' | 'partial';
  amount: number;
  requested_amount: number;
  evidence_kind: string;
  note: string | null;
  completed_at: string;
  recorded_at: string;
  original_local_date: string;
  backfilled: number;
  xp_rule_version: number;
  reversed_at: string | null;
  reversal_operation_id: string | null;
}

export interface XpEventRow {
  id: string;
  profile_id: string;
  quest_id: string | null;
  completion_id: string;
  operation_id: string;
  original_local_date: string;
  dimension: Dimension;
  delta: number;
  reason: 'completion' | 'reversal';
  rule_version: number;
  tz_offset_minutes: number;
  created_at: string;
  reverses_event_id: string | null;
}

export interface FocusRow {
  id: string;
  profile_id: string;
  quest_id: string | null;
  started_at: string;
  ended_at: string | null;
  accumulated_ms: number;
  active_since_ms: number | null;
  status: 'running' | 'paused' | 'finished';
  local_date: string;
  updated_at: string;
}

export interface MetricRow {
  id: string;
  profile_id: string;
  label: string;
  unit: string;
  direction: 'higher' | 'lower' | 'neutral';
  non_negative: number;
  baseline: number | null;
  created_at: string;
  updated_at: string;
}

export interface ObservationRow {
  id: string;
  metric_id: string;
  value: number;
  unit: string;
  observed_at: string;
  local_date: string;
  source: 'self_reported' | 'device' | 'assessment' | 'artifact';
  note: string | null;
  created_at: string;
}

export interface AchievementRow {
  profile_id: string;
  achievement_id: string;
  first_earned_at: string;
  status: 'earned' | 'revoked';
  last_changed_at: string;
  revealed_at: string | null;
}

export interface ReviewRow {
  id: string;
  campaign_id: string;
  week_start_local_date: string;
  period_start: string;
  period_end: string;
  summary_json: string;
  obstacles_json: string;
  recommendation_rule: string;
  recommendation_json: string;
  user_decision: 'accepted' | 'declined' | 'none';
  priority_dimension: string | null;
  created_at: string;
}

export interface OperationRow {
  id: string;
  profile_id: string;
  kind: string;
  payload_hash: string;
  result_json: string;
  created_at: string;
}

export interface ComebackRow {
  id: string;
  campaign_id: string;
  week_start_local_date: string;
  state: 'shown' | 'accepted' | 'dismissed';
  created_at: string;
  updated_at: string;
}

/** User-data tables in FK-safe insertion order (reverse for deletion). Used by export/import/reset. */
export const USER_TABLES = [
  'profiles',
  'preferences',
  'campaigns',
  'campaign_pauses',
  'campaign_days',
  'quests',
  'completions',
  'xp_events',
  'focus_sessions',
  'metric_definitions',
  'observations',
  'achievements',
  'reviews',
  'comeback_prompts',
] as const;
export type UserTable = (typeof USER_TABLES)[number];
