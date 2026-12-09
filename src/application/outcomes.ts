import { isValidLocalDate } from '@/domain/dates';
import { compareOutcome, validateMetricDefinition, validateObservationValue, type MetricDirection, type OutcomeComparison } from '@/domain/outcomes';
import { EVIDENCE_KINDS, type EvidenceKind } from '@/domain/types';
import { getProfile } from '@/data/repo';
import type { MetricRow, ObservationRow } from '@/data/rows';
import type { SqlExecutor } from '@/data/db';
import { syncAchievements } from './achievements';
import { AppError, nowIso, todayIn, write, type AppContext } from './context';

export interface MetricInput {
  label: string;
  unit: string;
  direction: MetricDirection;
  nonNegative: boolean;
  baseline: number | null;
}

function assertMetric(input: MetricInput) {
  const e = validateMetricDefinition(input);
  if (e) throw new AppError('invalid_input', e);
}

async function ownedMetric(tx: SqlExecutor, metricId: string) {
  const p = await getProfile(tx);
  if (!p) throw new AppError('no_profile');
  const m = await tx.first<MetricRow>('SELECT * FROM metric_definitions WHERE id = ? AND profile_id = ?', [metricId, p.id]);
  if (!m) throw new AppError('not_found');
  return { p, m };
}

export async function createMetric(ctx: AppContext, input: MetricInput): Promise<string> {
  assertMetric(input);
  return write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const id = ctx.ids.next();
    const now = nowIso(ctx);
    await tx.run(
      'INSERT INTO metric_definitions (id, profile_id, label, unit, direction, non_negative, baseline, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, p.id, input.label.trim(), input.unit.trim(), input.direction, input.nonNegative ? 1 : 0, input.baseline, now, now],
    );
    return id;
  });
}

/** Changing the unit never converts or rewrites existing observations: each keeps its own unit snapshot. */
export async function editMetric(ctx: AppContext, metricId: string, input: MetricInput): Promise<void> {
  assertMetric(input);
  await write(ctx, async (tx) => {
    await ownedMetric(tx, metricId);
    await tx.run('UPDATE metric_definitions SET label = ?, unit = ?, direction = ?, non_negative = ?, baseline = ?, updated_at = ? WHERE id = ?', [
      input.label.trim(), input.unit.trim(), input.direction, input.nonNegative ? 1 : 0, input.baseline, nowIso(ctx), metricId,
    ]);
  });
}

export async function deleteMetric(ctx: AppContext, metricId: string): Promise<void> {
  await write(ctx, async (tx) => {
    const { p } = await ownedMetric(tx, metricId);
    await tx.run('DELETE FROM metric_definitions WHERE id = ?', [metricId]);
    await syncAchievements(tx, ctx, p.id);
  });
}

export interface ObservationInput {
  value: number;
  localDate?: string;
  source?: EvidenceKind;
  note?: string | null;
}

export async function logObservation(ctx: AppContext, metricId: string, input: ObservationInput): Promise<{ id: string; unlocked: string[] }> {
  return write(ctx, async (tx) => {
    const { p, m } = await ownedMetric(tx, metricId);
    const e = validateObservationValue(input.value, m.non_negative === 1);
    if (e) throw new AppError('invalid_input', e);
    const today = todayIn(ctx, p.timezone);
    const localDate = input.localDate ?? today;
    if (!isValidLocalDate(localDate) || localDate > today) throw new AppError('invalid_input', 'Date cannot be in the future.');
    const source = input.source ?? 'self_reported';
    if (!EVIDENCE_KINDS.includes(source)) throw new AppError('invalid_input');
    if ((input.note ?? '').length > 280) throw new AppError('invalid_input', 'Note too long.');
    const id = ctx.ids.next();
    const now = nowIso(ctx);
    await tx.run('INSERT INTO observations (id, metric_id, value, unit, observed_at, local_date, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      id, m.id, input.value, m.unit, now, localDate, source, input.note?.trim() || null, now,
    ]);
    const changes = await syncAchievements(tx, ctx, p.id);
    return { id, unlocked: changes.filter((c) => c.kind !== 'revoke').map((c) => c.id) };
  });
}

export async function editObservation(ctx: AppContext, observationId: string, input: { value: number; note?: string | null }): Promise<void> {
  await write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    const row = await tx.first<ObservationRow & { non_negative: number }>(
      'SELECT o.*, m.non_negative FROM observations o JOIN metric_definitions m ON m.id = o.metric_id WHERE o.id = ? AND m.profile_id = ?',
      [observationId, p.id],
    );
    if (!row) throw new AppError('not_found');
    const e = validateObservationValue(input.value, row.non_negative === 1);
    if (e) throw new AppError('invalid_input', e);
    await tx.run('UPDATE observations SET value = ?, note = ? WHERE id = ?', [input.value, input.note?.trim() || null, observationId]);
  });
}

export async function deleteObservation(ctx: AppContext, observationId: string): Promise<void> {
  await write(ctx, async (tx) => {
    const p = await getProfile(tx);
    if (!p) throw new AppError('no_profile');
    await tx.run('DELETE FROM observations WHERE id = ? AND metric_id IN (SELECT id FROM metric_definitions WHERE profile_id = ?)', [observationId, p.id]);
    await syncAchievements(tx, ctx, p.id);
  });
}

export interface MetricView {
  metric: MetricRow;
  observations: ObservationRow[];
  comparison: OutcomeComparison | null;
}

export async function listMetrics(ctx: AppContext): Promise<MetricView[]> {
  return ctx.db.transaction(async (tx) => {
    const p = await getProfile(tx);
    if (!p) return [];
    const metrics = await tx.all<MetricRow>('SELECT * FROM metric_definitions WHERE profile_id = ? ORDER BY created_at', [p.id]);
    const out: MetricView[] = [];
    for (const m of metrics) {
      const obs = await tx.all<ObservationRow>('SELECT * FROM observations WHERE metric_id = ? ORDER BY local_date, observed_at', [m.id]);
      out.push({
        metric: m,
        observations: obs,
        comparison: compareOutcome(
          obs.map((o) => ({ id: o.id, value: o.value, unit: o.unit, localDate: o.local_date, observedAt: o.observed_at, source: o.source })),
          m.direction,
          m.unit,
          m.baseline,
        ),
      });
    }
    return out;
  });
}
