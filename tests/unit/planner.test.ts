import { getCatalog } from '@/content/catalog';
import { planDay, EMPTY_HISTORY, type PlannerPreferences } from '@/domain/planner';
import { addDays } from '@/domain/dates';

const catalog = getCatalog();
const reset = catalog.campaigns.get('reset')!;
const basePrefs: PlannerPreferences = {
  dailyMinutes: 20,
  coreCount: 2,
  selectedDimensions: ['discipline', 'emotional'],
  exclusions: [],
};

function plan(overrides: Partial<Parameters<typeof planDay>[0]> = {}) {
  return planDay({
    campaign: reset,
    catalog,
    campaignDay: 1,
    localDate: '2026-12-09',
    prefs: basePrefs,
    history: EMPTY_HISTORY,
    seed: 'campaign-1',
    ...overrides,
  });
}

describe('deterministic planner', () => {
  it('A04: identical inputs produce identical plans', () => {
    const plans = Array.from({ length: 5 }, () => plan());
    for (const p of plans) expect(p).toEqual(plans[0]);
  });

  it('respects the core time budget and core count, with optional quests separate', () => {
    for (let day = 1; day <= 30; day++) {
      const p = plan({ campaignDay: day, localDate: addDays('2026-12-09', day - 1) });
      expect(p.core.length).toBeGreaterThanOrEqual(1);
      expect(p.core.length).toBeLessThanOrEqual(2);
      expect(p.core.reduce((s, q) => s + q.minutes, 0)).toBeLessThanOrEqual(20);
      expect(p.optional.length).toBeLessThanOrEqual(2);
      expect(p.optional.every((q) => !q.isCore)).toBe(true);
      const ids = [...p.core, ...p.optional].map((q) => q.templateId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('A05: a 10-minute budget never exceeds 10 core minutes; a tiny budget falls back to a safe minimal version', () => {
    const p = plan({ prefs: { ...basePrefs, dailyMinutes: 10, coreCount: 3 } });
    expect(p.coreMinutes).toBeLessThanOrEqual(10);
    expect(p.core.length).toBeGreaterThanOrEqual(1);

    const builder = catalog.campaigns.get('builder')!;
    // Apply phase of builder: discipline.finish (25), career.build (25) etc. Budget 5 forces fallback or micro picks.
    const tight = planDay({
      campaign: builder,
      catalog,
      campaignDay: 70,
      localDate: '2026-12-09',
      prefs: { ...basePrefs, dailyMinutes: 5, coreCount: 3, selectedDimensions: ['career'], exclusions: ['discipline.priority', 'discipline.environment', 'career.next'] },
      history: EMPTY_HISTORY,
      seed: 's',
    });
    expect(tight.coreMinutes).toBeLessThanOrEqual(5);
    expect(tight.core).toHaveLength(1);
    expect(tight.fallback).toBe('alternative');
    expect(tight.core[0]!.adapted).toBe(true);
    expect(tight.core[0]!.originalCriterion).not.toBeNull();
  });

  it('prioritises the primary goal dimension', () => {
    const p = plan({ prefs: { ...basePrefs, selectedDimensions: ['lifestyle'] } });
    expect(p.core[0]!.dimension).toBe('lifestyle');
  });

  it('offers milestones (boss missions) only as optional quests on phase boundary days', () => {
    const boundary = plan({ campaignDay: 10 });
    expect(boundary.optional.some((q) => q.kind === 'milestone' && q.templateId === 'discipline.milestone')).toBe(true);
    const mid = plan({ campaignDay: 5 });
    expect([...mid.core, ...mid.optional].some((q) => q.kind === 'milestone')).toBe(false);
    expect(boundary.core.some((q) => q.kind === 'milestone')).toBe(false);
  });

  it('applies exclusions, repetition limits and skip penalties', () => {
    const p = plan({ prefs: { ...basePrefs, exclusions: ['discipline.priority'] } });
    expect([...p.core, ...p.optional].map((q) => q.templateId)).not.toContain('discipline.priority');

    const limited = plan({ history: { ...EMPTY_HISTORY, plannedLast6Days: { 'discipline.environment': 3 } } });
    expect([...limited.core, ...limited.optional].map((q) => q.templateId)).not.toContain('discipline.environment');

    const base = plan();
    const top = base.core[0]!.templateId;
    const penalised = plan({ history: { ...EMPTY_HISTORY, skipsLast14Days: { [top]: 2 } } });
    expect(penalised.core[0]!.templateId).not.toBe(top);
  });

  it('boosts neglected selected dimensions', () => {
    const p = plan({ prefs: { ...basePrefs, selectedDimensions: ['discipline', 'lifestyle'], coreCount: 1 }, history: { ...EMPTY_HISTORY, neglectedDimensions: ['lifestyle'] } });
    // discipline primary: 30+20+15 = 65 vs lifestyle neglected 20+15+10 = 45 -> discipline still first, but lifestyle ranked above emotional.
    expect(p.core[0]!.dimension).toBe('discipline');
    expect(p.optional.map((q) => q.dimension)).toContain('lifestyle');
  });
});
