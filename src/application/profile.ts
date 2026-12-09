import type { Catalog } from '@/domain/catalog';
import { isValidTimeZone } from '@/domain/dates';
import { planDay, EMPTY_HISTORY, MAX_DAILY_MINUTES, MIN_DAILY_MINUTES, type DayPlan } from '@/domain/planner';
import { DIMENSIONS, INTENSITIES, type Dimension, type Intensity, type Locale } from '@/domain/types';
import { migrate } from '@/data/migrations';
import { getOpenCampaign, getPreferences, getProfile } from '@/data/repo';
import type { PreferencesRow, ProfileRow } from '@/data/rows';
import type { SqlExecutor } from '@/data/db';
import { AppError, nowIso, todayIn, write, type AppContext } from './context';
import { startCampaignTx } from './campaigns';
import { dropUntouchedFutureDays, ensurePlanTx } from './planning';

export const INTENSITY_CORE_COUNT: Record<Intensity, number> = { gentle: 1, steady: 2, ambitious: 3 };

export async function initialize(ctx: AppContext): Promise<{ profile: ProfileRow | null; migratedFrom: number; schema: number }> {
  const m = await migrate(ctx.db);
  const profile = await getProfile(ctx.db);
  if (profile) await write(ctx, (tx) => ensurePlanTx(tx, ctx));
  return { profile, migratedFrom: m.from, schema: m.to };
}

export interface OnboardingInput {
  locale: Locale;
  timezone: string;
  displayName?: string | null;
  identityStatement?: string | null;
  dimensions: Dimension[];
  weekdays: number[];
  dailyMinutes: number;
  intensity: Intensity;
  confidence?: number | null;
  campaignTemplateId: string;
  startToday: boolean;
  isDemo?: boolean;
}

export function validateOnboarding(ctx: AppContext, input: OnboardingInput): void {
  const dims = new Set(input.dimensions);
  if (dims.size < 1 || dims.size > 3 || dims.size !== input.dimensions.length || ![...dims].every((d) => DIMENSIONS.includes(d)))
    throw new AppError('invalid_input', 'Choose 1 to 3 distinct dimensions.');
  const wd = new Set(input.weekdays);
  if (wd.size < 1 || ![...wd].every((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    throw new AppError('invalid_input', 'Choose at least one active weekday.');
  if (!Number.isInteger(input.dailyMinutes) || input.dailyMinutes < MIN_DAILY_MINUTES || input.dailyMinutes > MAX_DAILY_MINUTES)
    throw new AppError('invalid_input', `Daily time must be ${MIN_DAILY_MINUTES}–${MAX_DAILY_MINUTES} minutes.`);
  if (!INTENSITIES.includes(input.intensity)) throw new AppError('invalid_input', 'Unknown intensity.');
  if (input.confidence != null && (!Number.isInteger(input.confidence) || input.confidence < 1 || input.confidence > 5))
    throw new AppError('invalid_input', 'Confidence must be 1–5.');
  if (!isValidTimeZone(input.timezone)) throw new AppError('invalid_input', 'Unknown time zone.');
  if (!ctx.catalog.campaigns.has(input.campaignTemplateId)) throw new AppError('unknown_campaign_template');
  if ((input.identityStatement ?? '').length > 280) throw new AppError('invalid_input', 'Identity statement is limited to 280 characters.');
  if ((input.displayName ?? '').length > 40) throw new AppError('invalid_input', 'Name is limited to 40 characters.');
}

/** Pure preview of the first day for the onboarding screen (nothing persisted). */
export function previewFirstDay(catalog: Catalog, input: Pick<OnboardingInput, 'dimensions' | 'dailyMinutes' | 'intensity' | 'campaignTemplateId'>, date: string): DayPlan | null {
  const template = catalog.campaigns.get(input.campaignTemplateId);
  if (!template || input.dimensions.length === 0) return null;
  return planDay({
    campaign: template,
    catalog,
    campaignDay: 1,
    localDate: date,
    prefs: { dailyMinutes: input.dailyMinutes, coreCount: INTENSITY_CORE_COUNT[input.intensity], selectedDimensions: input.dimensions, exclusions: [] },
    history: EMPTY_HISTORY,
    seed: 'preview',
  });
}

/** Creates the single local profile, its preferences and the first campaign. Never seeds fake accomplishments. */
export async function createProfile(ctx: AppContext, input: OnboardingInput): Promise<{ profileId: string; campaignId: string }> {
  validateOnboarding(ctx, input);
  return write(ctx, async (tx) => {
    if (await getProfile(tx)) throw new AppError('profile_exists');
    const id = ctx.ids.next();
    const now = nowIso(ctx);
    await tx.run(
      `INSERT INTO profiles (id, locale, timezone, display_name, identity_statement, goals_json, theme, title, titles_enabled, confidence, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '[]', 'system', NULL, 1, ?, ?, ?, ?)`,
      [id, input.locale, input.timezone, input.displayName?.trim() || null, input.identityStatement?.trim() || null, input.confidence ?? null, input.isDemo ? 1 : 0, now, now],
    );
    await tx.run(
      `INSERT INTO preferences (profile_id, daily_minutes, budget_cap_minutes, core_count, intensity, selected_dimensions_json, weekdays_json, exclusions_json, reduced_motion, analytics_opt_in, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 0, 0, ?)`,
      [id, input.dailyMinutes, input.dailyMinutes, INTENSITY_CORE_COUNT[input.intensity], input.intensity, JSON.stringify(input.dimensions), JSON.stringify([...new Set(input.weekdays)].sort()), now],
    );
    const campaignId = await startCampaignTx(tx, ctx, { profileId: id, timezone: input.timezone, templateId: input.campaignTemplateId, startToday: input.startToday, replace: false });
    return { profileId: id, campaignId };
  });
}

export interface ProfilePatch {
  locale?: Locale;
  theme?: ProfileRow['theme'];
  displayName?: string | null;
  identityStatement?: string | null;
  goals?: string[];
  title?: string | null;
  titlesEnabled?: boolean;
}

export async function updateProfile(ctx: AppContext, patch: ProfilePatch): Promise<void> {
  if (patch.goals && (patch.goals.length > 3 || patch.goals.some((g) => g.length > 120))) throw new AppError('invalid_input', 'Up to 3 goals of 120 characters.');
  if ((patch.identityStatement ?? '').length > 280) throw new AppError('invalid_input', 'Identity statement is limited to 280 characters.');
  await write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const next = {
      locale: patch.locale ?? p.locale,
      theme: patch.theme ?? p.theme,
      display_name: patch.displayName !== undefined ? patch.displayName?.trim() || null : p.display_name,
      identity_statement: patch.identityStatement !== undefined ? patch.identityStatement?.trim() || null : p.identity_statement,
      goals_json: patch.goals ? JSON.stringify(patch.goals.map((g) => g.trim()).filter(Boolean)) : p.goals_json,
      title: patch.title !== undefined ? patch.title : p.title,
      titles_enabled: patch.titlesEnabled !== undefined ? (patch.titlesEnabled ? 1 : 0) : p.titles_enabled,
    };
    await tx.run(
      `UPDATE profiles SET locale = ?, theme = ?, display_name = ?, identity_statement = ?, goals_json = ?, title = ?, titles_enabled = ?, updated_at = ? WHERE id = ?`,
      [next.locale, next.theme, next.display_name, next.identity_statement, next.goals_json, next.title, next.titles_enabled, nowIso(ctx), p.id],
    );
  });
}

export interface PreferencesPatch {
  dailyMinutes?: number;
  coreCount?: number;
  weekdays?: number[];
  dimensions?: Dimension[];
  exclusions?: string[];
  reducedMotion?: boolean;
  intensity?: Intensity;
}

export async function updatePreferencesTx(tx: SqlExecutor, ctx: AppContext, patch: PreferencesPatch): Promise<PreferencesRow> {
  const p = await getProfile(tx);
  if (!p) throw new AppError('no_profile');
  const prefs = await getPreferences(tx, p.id);
  if (!prefs) throw new AppError('no_profile');
  if (patch.dailyMinutes !== undefined && (!Number.isInteger(patch.dailyMinutes) || patch.dailyMinutes < MIN_DAILY_MINUTES || patch.dailyMinutes > MAX_DAILY_MINUTES))
    throw new AppError('invalid_input', 'Daily time out of range.');
  if (patch.coreCount !== undefined && (!Number.isInteger(patch.coreCount) || patch.coreCount < 1 || patch.coreCount > 3)) throw new AppError('invalid_input', 'Core count must be 1–3.');
  if (patch.weekdays && (patch.weekdays.length < 1 || patch.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6))) throw new AppError('invalid_input', 'At least one weekday.');
  if (patch.dimensions && (patch.dimensions.length < 1 || patch.dimensions.length > 3 || new Set(patch.dimensions).size !== patch.dimensions.length || patch.dimensions.some((d) => !DIMENSIONS.includes(d))))
    throw new AppError('invalid_input', 'Choose 1 to 3 distinct dimensions.');
  if (patch.exclusions && patch.exclusions.some((id) => !ctx.catalog.quests.has(id))) throw new AppError('invalid_input', 'Unknown quest in exclusions.');
  const dailyMinutes = patch.dailyMinutes ?? prefs.daily_minutes;
  const next: PreferencesRow = {
    ...prefs,
    daily_minutes: dailyMinutes,
    // An explicit budget change by the user also moves the cap used by "increase" recommendations.
    budget_cap_minutes: patch.dailyMinutes !== undefined ? Math.max(dailyMinutes, MIN_DAILY_MINUTES) : prefs.budget_cap_minutes,
    core_count: patch.coreCount ?? (patch.intensity ? INTENSITY_CORE_COUNT[patch.intensity] : prefs.core_count),
    intensity: patch.intensity ?? prefs.intensity,
    weekdays_json: patch.weekdays ? JSON.stringify([...new Set(patch.weekdays)].sort()) : prefs.weekdays_json,
    selected_dimensions_json: patch.dimensions ? JSON.stringify(patch.dimensions) : prefs.selected_dimensions_json,
    exclusions_json: patch.exclusions ? JSON.stringify([...new Set(patch.exclusions)]) : prefs.exclusions_json,
    reduced_motion: patch.reducedMotion !== undefined ? (patch.reducedMotion ? 1 : 0) : prefs.reduced_motion,
    updated_at: nowIso(ctx),
  };
  await tx.run(
    `UPDATE preferences SET daily_minutes = ?, budget_cap_minutes = ?, core_count = ?, intensity = ?, weekdays_json = ?, selected_dimensions_json = ?,
       exclusions_json = ?, reduced_motion = ?, updated_at = ? WHERE profile_id = ?`,
    [next.daily_minutes, next.budget_cap_minutes, next.core_count, next.intensity, next.weekdays_json, next.selected_dimensions_json, next.exclusions_json, next.reduced_motion, next.updated_at, p.id],
  );
  const planningChanged = patch.dailyMinutes !== undefined || patch.coreCount !== undefined || patch.weekdays || patch.dimensions || patch.exclusions || patch.intensity;
  const campaign = await getOpenCampaign(tx, p.id);
  if (planningChanged && campaign) {
    // Future dates only: today and history are never rewritten.
    await dropUntouchedFutureDays(tx, campaign.id, todayIn(ctx, campaign.timezone));
    await ensurePlanTx(tx, ctx);
  }
  return next;
}

export async function updatePreferences(ctx: AppContext, patch: PreferencesPatch): Promise<PreferencesRow> {
  return write(ctx, (tx) => updatePreferencesTx(tx, ctx, patch));
}
