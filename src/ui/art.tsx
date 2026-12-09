import { memo, useMemo } from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { AchievementDefinition } from '@/domain/achievements';
import type { Dimension } from '@/domain/types';
import { fnv1a } from '@/domain/planner';

// All artwork here is original vector geometry drawn in code (see assets/ASSET_MANIFEST.md).

const ICONS = {
  today: 'M12 8a4 4 0 100 8 4 4 0 000-8z M12 2v2.5 M12 19.5V22 M4.9 4.9l1.8 1.8 M17.3 17.3l1.8 1.8 M2 12h2.5 M19.5 12H22 M4.9 19.1l1.8-1.8 M17.3 6.7l1.8-1.8',
  journey: 'M6 21V3.5 M6 4h11l-2.5 4L17 12H6',
  progress: 'M5 20v-8 M12 20V5 M19 20v-11 M3 20.5h18',
  collection: 'M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z M12 8.5l1.1 2.3 2.5.3-1.8 1.7.5 2.5L12 14.1l-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z',
  profile: 'M12 4a4 4 0 100 8 4 4 0 000-8z M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8.5 5v14 M15.5 5v14',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  plus: 'M12 5v14 M5 12h14',
  close: 'M6 6l12 12 M18 6L6 18',
  undo: 'M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 010 11H10',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18z M12 7.5V12l3 2',
  target: 'M12 3a9 9 0 100 18 9 9 0 000-18z M12 7a5 5 0 100 10 5 5 0 000-10z M12 11a1 1 0 100 2 1 1 0 000-2z',
  leaf: 'M5 19c8.5 0 14-5.5 14-14C10.5 5 5 10.5 5 19z M5 19l7.5-7.5',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  share: 'M12 3v12 M7.5 7.5L12 3l4.5 4.5 M5 13.5V20h14v-6.5',
  trash: 'M4 7h16 M9.5 7V4h5v3 M6.5 7l1 13h9l1-13',
  moon: 'M19.5 14.5A8 8 0 019.5 4.5a7.5 7.5 0 1010 10z',
  history: 'M3.5 12a8.5 8.5 0 102.5-6 M3 4v4h4 M12 8v4.5l3 1.5',
  skip: 'M6 5l8 7-8 7 M18 5v14',
  minus: 'M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4',
} as const;

export type IconName = keyof typeof ICONS;

export const Icon = memo(function Icon({ name, size = 22, color, strokeWidth = 1.8, filled = false }: { name: IconName; size?: number; color: string; strokeWidth?: number; filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={ICONS[name]} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill={filled ? color : 'none'} />
    </Svg>
  );
});

const DIM_GLYPHS: Record<Dimension, string> = {
  physical: 'M3 12h4l2.2-5.5 4.6 11 2.2-5.5H21',
  cognitive: 'M3 6.5c3-1.2 6-1 9 1 3-2 6-2.2 9-1v12c-3-1.2-6-1-9 1-3-2-6-2.2-9-1z M12 7.5v12',
  discipline: 'M12 3a9 9 0 100 18 9 9 0 000-18z M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9z M12 11.2a.8.8 0 100 1.6.8.8 0 000-1.6z',
  social: 'M9 7a5 5 0 100 10 5 5 0 000-10z M15 7a5 5 0 100 10 5 5 0 000-10z',
  career: 'M4 8.5h16v10.5H4z M9 8.5V5.5h6v3 M4 13h16',
  financial: 'M12 3a9 9 0 100 18 9 9 0 000-18z M12 6.5v11 M14.8 9.3h-3.8a1.7 1.7 0 000 3.4h2a1.7 1.7 0 010 3.4H9.2',
  emotional: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0112 7.2a4.2 4.2 0 017.5 2.6C19.5 15.4 12 20 12 20z',
  lifestyle: 'M4 11.5l8-6.5 8 6.5V20H4z M10 20v-5h4v5',
};

export const DimensionGlyph = memo(function DimensionGlyph({ dimension, size = 20, color }: { dimension: Dimension; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={DIM_GLYPHS[dimension]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
});

const MOTIFS: Record<AchievementDefinition['motif'], string> = {
  spark: 'M32 18l3.2 9.8L45 31l-9.8 3.2L32 44l-3.2-9.8L19 31l9.8-3.2z',
  steps: 'M18 44h8v-7h8v-7h8v-7h4 M18 44h28',
  tower: 'M26 46V24l6-6 6 6v22 M22 46h20 M30 30h4 M30 37h4',
  summit: 'M16 44l11-17 6 8 4-5 11 14z M27 27l2.5 4',
  sun: 'M32 25a7 7 0 100 14 7 7 0 000-14z M32 16v4 M32 44v4 M16 32h4 M44 32h4 M20.7 20.7l2.8 2.8 M40.5 40.5l2.8 2.8 M20.7 43.3l2.8-2.8 M40.5 23.5l2.8-2.8',
  calendar: 'M20 22h24v22H20z M20 29h24 M26 18v7 M38 18v7 M26 35h4 M34 35h4 M26 40h4',
  hourglass: 'M23 18h18 M23 46h18 M25 18c0 8 14 8 14 14s-14 6-14 14 M39 18c0 8-14 8-14 14s14 6 14 14',
  flame: 'M32 46c-7 0-11-4.5-11-10 0-7 7-9 7-17 5 3 6 8 5 11 2-1 4-3 4-6 4 4 6 7 6 12 0 5.5-4 10-11 10z',
  laurel: 'M32 46V30 M32 46c-9-2-13-10-12-19 M32 46c9-2 13-10 12-19 M22 35l-4 1 M21 29l-3-2 M42 35l4 1 M43 29l3-2 M32 22a4 4 0 100 8 4 4 0 000-8z',
  pin: 'M32 46s-10-10-10-17a10 10 0 0120 0c0 7-10 17-10 17z M32 25a4 4 0 100 8 4 4 0 000-8z',
  return: 'M24 30l-5-5 5-5 M19 25h15a9 9 0 010 18h-8',
  prism: 'M32 18l14 26H18z M32 18v26 M18 44l14-12 14 12',
};

export const DIM_OR_BRASS = (tint: AchievementDefinition['tint'], dimColors: Record<Dimension, string>, brass: string) =>
  tint === 'brass' ? brass : dimColors[tint];

/** Original medal emblem: faceted octagon, ring and a line motif. */
export const Emblem = memo(function Emblem({
  motif,
  tint,
  size = 72,
  state,
  surface,
  muted,
}: {
  motif: AchievementDefinition['motif'];
  tint: string;
  size?: number;
  state: 'earned' | 'locked' | 'revoked';
  surface: string;
  muted: string;
}) {
  const id = `em-${motif}-${state}`;
  const lit = state === 'earned';
  const stroke = lit ? tint : muted;
  const octagon = 'M22 6h20l16 16v20L42 58H22L6 42V22z';
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={lit ? tint : surface} stopOpacity={lit ? 0.45 : 0.6} />
          <Stop offset="1" stopColor={surface} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Path d={octagon} fill={`url(#${id})`} stroke={stroke} strokeWidth={1.5} strokeDasharray={state === 'locked' ? '3 3' : undefined} />
      <Circle cx={32} cy={32} r={19} fill="none" stroke={stroke} strokeOpacity={lit ? 0.6 : 0.35} strokeWidth={1} />
      <Path d={MOTIFS[motif]} fill="none" stroke={stroke} strokeOpacity={lit ? 1 : 0.55} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
});

/** Topographic contour backdrop: an original, deterministic "map of the terrain ahead". */
export const HeroBackdrop = memo(function HeroBackdrop({ width, height, seed, from, to, line, glow }: { width: number; height: number; seed: string; from: string; to: string; line: string; glow: string }) {
  const paths = useMemo(() => {
    const h = fnv1a(seed);
    const cx = width * (0.62 + ((h % 17) / 100));
    const cy = height * (0.35 + (((h >> 5) % 21) / 100));
    const out: string[] = [];
    for (let k = 1; k <= 11; k++) {
      const base = 18 + k * (Math.max(width, height) / 13);
      let d = '';
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wobble = 1 + 0.11 * Math.sin(a * 3 + (h % 7) + k * 0.6) + 0.06 * Math.sin(a * 5 + k + ((h >> 3) % 5));
        const x = cx + Math.cos(a) * base * wobble * 1.25;
        const y = cy + Math.sin(a) * base * wobble * 0.8;
        d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      out.push(`${d}Z`);
    }
    return { out, cx, cy };
  }, [seed, width, height]);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="hero-bg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
        <RadialGradient id="hero-glow" cx={paths.cx} cy={paths.cy} r={Math.max(width, height) * 0.55} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={glow} stopOpacity={0.28} />
          <Stop offset="1" stopColor={glow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#hero-bg)" />
      <Rect x={0} y={0} width={width} height={height} fill="url(#hero-glow)" />
      <G>
        {paths.out.map((d, i) => (
          <Path key={i} d={d} stroke={line} strokeOpacity={0.05 + i * 0.012} strokeWidth={1} fill="none" />
        ))}
      </G>
    </Svg>
  );
});

export const Ring = memo(function Ring({ size, ratio, color, track, stroke = 6 }: { size: number; ratio: number; color: string; track: string; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return (
    <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      {clamped > 0 ? <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${c * clamped} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      /> : null}
    </Svg>
  );
});

export const BarChart = memo(function BarChart({ values, width, height, color, track, highlightLast = true }: { values: number[]; width: number; height: number; color: string; track: string; highlightLast?: boolean }) {
  const max = Math.max(1, ...values);
  const gap = 4;
  const bw = (width - gap * (values.length - 1)) / Math.max(1, values.length);
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * (height - 4));
        return (
          <Rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={3} fill={v > 0 ? color : track} fillOpacity={v > 0 && highlightLast && i !== values.length - 1 ? 0.7 : 1} />
        );
      })}
    </Svg>
  );
});
