import { contrastRatio, DARK, DIMENSION_COLORS, LIGHT } from '@/ui/theme';

describe('theme contrast (WCAG AA)', () => {
  it.each([
    ['dark', DARK],
    ['light', LIGHT],
  ] as const)('%s palette: text >= 4.5:1 on canvas, surface and elevated', (_n, p) => {
    for (const bg of [p.canvas, p.surface, p.elevated]) {
      expect(contrastRatio(p.text, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.muted, bg)).toBeGreaterThanOrEqual(4.5);
    }
    for (const c of [p.accent, p.success, p.warning, p.danger]) expect(contrastRatio(c, p.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.accentText, p.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('dimension colours meet 3:1 for non-text graphics on surfaces', () => {
    for (const c of Object.values(DIMENSION_COLORS.dark)) expect(contrastRatio(c, DARK.surface)).toBeGreaterThanOrEqual(3);
    for (const c of Object.values(DIMENSION_COLORS.light)) expect(contrastRatio(c, LIGHT.surface)).toBeGreaterThanOrEqual(3);
  });
});
