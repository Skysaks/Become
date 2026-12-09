import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { updateProfile } from '@/application/profile';
import { getProgress } from '@/application/queries';
import type { AdherenceWindow } from '@/domain/adherence';
import { DIMENSIONS, type Dimension } from '@/domain/types';
import { formatLocalDate, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { BarChart, DimensionGlyph, Ring } from '@/ui/art';
import { Button, Card, LoadingBlock, ProgressBar, Row, Screen, Section, Stat, Txt, useDimColor } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

function DimRow({ d, value, max }: { d: Dimension; value: number; max: number }) {
  const { t } = useApp();
  const c = useDimColor(d);
  return (
    <View style={{ gap: 6, marginBottom: SPACE.md }}>
      <Row gap={SPACE.sm}>
        <DimensionGlyph dimension={d} color={c} size={18} />
        <Txt variant="small" weight="600" style={{ flex: 1 }}>{t(`dim.${d}` as StringKey)}</Txt>
        <Txt variant="small" muted style={{ fontVariant: ['tabular-nums'] }}>{t('common.xp', { n: value })}</Txt>
      </Row>
      <ProgressBar ratio={max > 0 ? value / max : 0} color={c} label={`${t(`dim.${d}` as StringKey)}: ${value} XP`} height={6} />
    </View>
  );
}

function AdherenceTile({ w, days }: { w: AdherenceWindow; days: number }) {
  const { t, palette: p } = useApp();
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: SPACE.sm, padding: SPACE.md }}>
      <View accessible accessibilityLabel={`${t('progress.window', { n: days })}: ${w.ratio === null ? t('common.notEnoughData') : `${Math.round(w.ratio * 100)}%`}`} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Ring size={64} ratio={w.ratio ?? 0} color={p.success} track={p.elevated} stroke={5} />
        <Txt weight="700" style={{ position: 'absolute' }}>{w.ratio === null ? '—' : `${Math.round(w.ratio * 100)}%`}</Txt>
      </View>
      <Txt variant="caption" muted center>{t('progress.window', { n: days })}</Txt>
      <Txt variant="caption" center>{w.ratio === null ? t('common.notEnoughData') : t('progress.ratio', { full: w.full, due: w.due })}</Txt>
      {w.partial > 0 ? <Txt variant="caption" muted center>{t('progress.partialSeparate', { n: w.partial })}</Txt> : null}
    </Card>
  );
}

export default function Progress() {
  const { t, locale, palette: p, run, reloadSettings } = useApp();
  const { width } = useWindowDimensions();
  const { data: v, loading } = useQuery(getProgress);
  if (loading || !v) return <Screen title={t('progress.title')}><LoadingBlock /></Screen>;
  const maxDim = Math.max(1, ...DIMENSIONS.map((d) => v.byDimension[d]));
  const sortedDims = [...DIMENSIONS].sort((a, b) => v.byDimension[b] - v.byDimension[a]);
  const ts = v.titleSuggestion;

  return (
    <Screen title={t('progress.title')}>
      <Card style={{ gap: SPACE.sm }}>
        <Txt variant="small" muted>{t('progress.lifetime')}</Txt>
        <Row>
          <Txt variant="display" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{v.xp.xp}</Txt>
          <Txt variant="lead" color={p.accent}>{t('today.level', { n: v.xp.level })}</Txt>
        </Row>
        <ProgressBar ratio={v.xp.ratio} label={t('today.xpToNext', { n: v.xp.neededForNext, level: v.xp.level + 1 })} />
        <Txt variant="caption" muted>{t('progress.levelRange', { a: v.xp.currentThreshold, b: v.xp.nextThreshold })} · {t('today.xpToNext', { n: v.xp.neededForNext, level: v.xp.level + 1 })}</Txt>
      </Card>

      <Section title={t('progress.adherence')}>
        <Row gap={SPACE.sm} style={{ alignItems: 'stretch' }}>
          <AdherenceTile w={v.adherence7} days={7} />
          <AdherenceTile w={v.adherence30} days={30} />
          <AdherenceTile w={v.adherence90} days={90} />
        </Row>
      </Section>

      <Section title={t('progress.daily')}>
        <Card style={{ gap: SPACE.sm }}>
          <BarChart values={v.dailyXp.map((d) => d.xp)} width={width - SPACE.lg * 4} height={96} color={p.accent} track={p.elevated} />
          <Row>
            <Txt variant="caption" muted style={{ flex: 1 }}>{formatLocalDate(locale, v.dailyXp[0]!.date)}</Txt>
            <Txt variant="caption" muted>{formatLocalDate(locale, v.dailyXp[v.dailyXp.length - 1]!.date)}</Txt>
          </Row>
          <Txt variant="caption" muted accessibilityRole="text">
            {v.dailyXp.filter((d) => d.xp > 0).map((d) => `${formatLocalDate(locale, d.date)}: ${d.xp}`).join(', ') || t('common.notEnoughData')}
          </Txt>
        </Card>
      </Section>

      <Section title={t('progress.dimensions')}>
        <Card>
          {sortedDims.map((d) => <DimRow key={d} d={d} value={v.byDimension[d]} max={maxDim} />)}
          <Txt variant="caption" muted>{t('progress.dimensionsNote')}</Txt>
        </Card>
      </Section>

      {ts.kind !== 'none' ? (
        <Card style={{ marginTop: SPACE.lg, gap: SPACE.sm }}>
          {ts.kind === 'single' ? (
            <>
              <Txt weight="700">{t('progress.title.suggest', { title: t(`title.${ts.title}` as StringKey) })}</Txt>
              <Txt variant="small" muted>{t('progress.title.why', { share: Math.round(ts.share * 100), dimension: t(`dim.${ts.dimension}` as StringKey) })}</Txt>
              <Button label={t('progress.title.adopt')} kind="secondary" compact onPress={async () => { await run((c) => updateProfile(c, { title: ts.title })); await reloadSettings(); }} />
            </>
          ) : (
            <>
              <Txt variant="small" muted>{t('progress.title.tie')}</Txt>
              <Row wrap gap={SPACE.sm}>
                {ts.options.map((o) => (
                  <Button key={o} label={t(`title.${o}` as StringKey)} kind="secondary" compact onPress={async () => { await run((c) => updateProfile(c, { title: o })); await reloadSettings(); }} />
                ))}
              </Row>
            </>
          )}
        </Card>
      ) : null}

      <Section title={t('progress.counts')}>
        <Row gap={SPACE.sm} style={{ alignItems: 'stretch' }}>
          <Stat label={t('progress.full')} value={String(v.counts.full)} />
          <Stat label={t('progress.partial')} value={String(v.counts.partial)} />
        </Row>
        <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm, alignItems: 'stretch' }}>
          <Stat label={t('progress.skipped')} value={String(v.counts.skipped)} />
          <Stat label={t('progress.missed')} value={String(v.counts.missed)} />
        </Row>
        <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm, alignItems: 'stretch' }}>
          <Stat label={t('progress.focus')} value={String(v.focusMinutes)} />
          <Stat label={t('progress.activeDays')} value={String(v.activeDays)} />
          <Stat label={t('progress.streak')} value={t('today.streakDays', { n: v.streak })} />
        </Row>
      </Section>

      <Section title={t('progress.review')}>
        <Button label={t('progress.openReview')} kind="secondary" icon="progress" onPress={() => router.push('/review')} disabled={!v.hasCampaign} />
      </Section>
      <Section title={t('progress.outcomes')}>
        <Txt variant="small" muted style={{ marginBottom: SPACE.sm }}>{t('progress.outcomesBody')}</Txt>
        <Button label={t('progress.openOutcomes')} kind="secondary" icon="target" onPress={() => router.push('/outcome')} />
      </Section>
      <Button label={t('progress.history')} kind="ghost" icon="history" onPress={() => router.push('/history')} style={{ marginTop: SPACE.lg }} />
    </Screen>
  );
}
