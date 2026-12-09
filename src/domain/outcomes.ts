import type { EvidenceKind } from './types';

export type MetricDirection = 'higher' | 'lower' | 'neutral';

export interface MetricDefinitionInput {
  label: string;
  unit: string;
  direction: MetricDirection;
  nonNegative: boolean;
  baseline: number | null;
}

export interface ObservationPoint {
  id: string;
  value: number;
  unit: string;
  localDate: string;
  observedAt: string;
  source: EvidenceKind;
}

export type OutcomeError = 'label_required' | 'unit_required' | 'not_finite' | 'negative_not_allowed' | 'too_long';

export function validateMetricDefinition(input: MetricDefinitionInput): OutcomeError | null {
  if (!input.label.trim()) return 'label_required';
  if (!input.unit.trim()) return 'unit_required';
  if (input.label.length > 60 || input.unit.length > 20) return 'too_long';
  if (input.baseline !== null) return validateObservationValue(input.baseline, input.nonNegative);
  return null;
}

export function parseNumericInput(text: string): number | null {
  const normalized = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function validateObservationValue(value: number, nonNegative: boolean): OutcomeError | null {
  if (!Number.isFinite(value)) return 'not_finite';
  if (nonNegative && value < 0) return 'negative_not_allowed';
  return null;
}

export interface OutcomeComparison {
  unit: string;
  latest: ObservationPoint;
  baseline: { value: number; source: 'baseline' | 'first_observation' } | null;
  delta: number | null;
  trend: 'improved' | 'declined' | 'unchanged' | 'n/a';
  /** Points in the same unit as the latest observation; other units are never mixed. */
  comparable: ObservationPoint[];
  excludedOtherUnits: number;
}

/** Compares only observations sharing the latest observation's unit. No invented values. */
export function compareOutcome(
  points: readonly ObservationPoint[],
  direction: MetricDirection,
  definitionUnit: string,
  definitionBaseline: number | null,
): OutcomeComparison | null {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => (a.localDate === b.localDate ? a.observedAt.localeCompare(b.observedAt) : a.localDate.localeCompare(b.localDate)));
  const latest = sorted[sorted.length - 1]!;
  const comparable = sorted.filter((p) => p.unit === latest.unit);
  let baseline: OutcomeComparison['baseline'] = null;
  if (definitionBaseline !== null && definitionUnit === latest.unit) baseline = { value: definitionBaseline, source: 'baseline' };
  else if (comparable.length > 1) baseline = { value: comparable[0]!.value, source: 'first_observation' };
  const delta = baseline ? latest.value - baseline.value : null;
  let trend: OutcomeComparison['trend'] = 'n/a';
  if (delta !== null) {
    if (delta === 0 || direction === 'neutral') trend = delta === 0 ? 'unchanged' : 'n/a';
    else trend = (delta > 0) === (direction === 'higher') ? 'improved' : 'declined';
  }
  return { unit: latest.unit, latest, baseline, delta, trend, comparable, excludedOtherUnits: sorted.length - comparable.length };
}
