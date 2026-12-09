import {
  applyDailyCap,
  DAILY_POSITIVE_XP_CAP,
  levelForXp,
  levelProgress,
  lifetimeXp,
  requestedAward,
  thresholdForLevel,
} from '@/domain/xp';

describe('XP rules v1', () => {
  it('A14: level boundaries', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(299)).toBe(2);
    expect(levelForXp(300)).toBe(3);
    expect(levelForXp(599)).toBe(3);
    expect(levelForXp(600)).toBe(4);
    for (let l = 1; l < 60; l++) {
      expect(levelForXp(thresholdForLevel(l))).toBe(l);
      expect(levelForXp(thresholdForLevel(l + 1) - 1)).toBe(l);
    }
  });

  it('clamps invalid numeric input to non-negative integers', () => {
    expect(levelForXp(-50)).toBe(1);
    expect(levelForXp(Number.NaN)).toBe(1);
    expect(levelForXp(150.9)).toBe(2);
    expect(lifetimeXp([20, -20, -5])).toBe(0);
  });

  it('reports progress between thresholds', () => {
    const p = levelProgress(150);
    expect(p).toMatchObject({ level: 2, currentThreshold: 100, nextThreshold: 300, intoLevel: 50, neededForNext: 150 });
    expect(p.ratio).toBeCloseTo(0.25);
  });

  it('A08/A10: base and partial awards', () => {
    expect(requestedAward('standard', 'full')).toBe(20);
    expect(requestedAward('stretch', 'partial')).toBe(17);
    expect(requestedAward('micro', 'partial')).toBe(5);
    expect(requestedAward('milestone', 'full')).toBe(60);
  });

  it('A12: six 35-XP completions on one day are capped at 150 total', () => {
    let net = 0;
    const awards: number[] = [];
    for (let i = 0; i < 6; i++) {
      const d = applyDailyCap(35, net);
      awards.push(d.awarded);
      net += d.awarded;
    }
    expect(awards).toEqual([35, 35, 35, 35, 10, 0]);
    expect(net).toBe(DAILY_POSITIVE_XP_CAP);
    // Undo of a 35 award restores capacity.
    expect(applyDailyCap(35, net - 35).awarded).toBe(35);
  });
});
