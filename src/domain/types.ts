// Pure domain types. No React, Expo, SQLite or wall-clock access in src/domain.

export const DIMENSIONS = [
  'physical',
  'cognitive',
  'discipline',
  'social',
  'career',
  'financial',
  'emotional',
  'lifestyle',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const EFFORTS = ['micro', 'standard', 'stretch', 'milestone'] as const;
export type Effort = (typeof EFFORTS)[number];

export const QUALITIES = ['full', 'partial'] as const;
export type Quality = (typeof QUALITIES)[number];

export const QUEST_STATUSES = ['pending', 'completed', 'partial', 'skipped', 'rescheduled', 'expired'] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

export const DAY_KINDS = ['eligible', 'rest', 'paused'] as const;
export type DayKind = (typeof DAY_KINDS)[number];

export const CAMPAIGN_STATUSES = ['active', 'paused', 'completed', 'abandoned'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const EVIDENCE_KINDS = ['self_reported', 'device', 'assessment', 'artifact'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const INTENSITIES = ['gentle', 'steady', 'ambitious'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export type Locale = 'en' | 'fr';
export const LOCALES: readonly Locale[] = ['en', 'fr'];

export type LocalizedText = { en: string; fr: string };

/** YYYY-MM-DD calendar date in a specific IANA time zone. Never parsed as an instant. */
export type LocalDate = string;

export interface Clock {
  /** Epoch milliseconds (UTC). */
  now(): number;
}

export interface IdGenerator {
  next(): string;
}

export type Result<T, E extends string = string> =
  | { ok: true; value: T }
  | { ok: false; error: E; message?: string; details?: Record<string, unknown> };

export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
export const err = <E extends string>(error: E, message?: string, details?: Record<string, unknown>) =>
  ({ ok: false as const, error, message, details });
