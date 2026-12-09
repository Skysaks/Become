import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { getReviewDraft, submitReview } from '@/application/review';
import { OBSTACLES, type Obstacle } from '@/domain/review';
import type { Dimension } from '@/domain/types';
import { formatLocalDate, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Button, Card, Chip, ErrorNote, LoadingBlock, Row, Screen, Section, Stat, ToggleRow, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

export default function Review() {
  const { t, locale, palette: p, run } = useApp();
  const [wantsMore, setWantsMore] = useState(false);
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);
  const [priority, setPriority] = useState<Dimension | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { data, error } = useQuery((ctx) => getReviewDraft(ctx, wantsMore), [wantsMore]);

  if (error) return <Screen back title={t('review.title')}><Txt muted>{t('review.noCampaign')}</Txt></Screen>;
  if (!data) return <Screen back title={t('review.title')}><LoadingBlock /></Screen>;
  const s = data.summary;
  const rec = data.recommendation;
  const actionable = rec.kind === 'reduce' || rec.kind === 'increase';

  const save = async (decision: 'accepted' | 'declined') => {
    setErr(null);
    const r = await run((ctx) => submitReview(ctx, { wantsMore, obstacles, decision, priorityDimension: priority }));
    if (!r.ok) return setErr(r.error);
    setDone(true);
  };

  if (done)
    return (
      <Screen back title={t('review.title')}>
        <Card accent={p.success} style={{ gap: SPACE.md }}>
          <Txt variant="lead">{t('review.done')}</Txt>
          <Button label={t('common.close')} onPress={() => router.back()} />
        </Card>
      </Screen>
    );

  return (
    <Screen back title={t('review.title')}>
      <Txt muted>{t('review.period', { a: formatLocalDate(locale, s.periodStart), b: formatLocalDate(locale, s.periodEnd) })}</Txt>
      <Row gap={SPACE.sm} style={{ marginTop: SPACE.lg, alignItems: 'stretch' }}>
        <Stat label={t('today.momentum')} value={s.adherence.ratio === null ? '—' : `${Math.round(s.adherence.ratio * 100)}%`} hint={s.adherence.ratio === null ? t('common.notEnoughData') : t('progress.ratio', { full: s.adherence.full, due: s.adherence.due })} />
        <Stat label={t('review.xp')} value={String(s.xpNet)} />
        <Stat label={t('review.focus')} value={String(s.focusMinutes)} />
      </Row>
      <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm, alignItems: 'stretch' }}>
        <Stat label={t('review.completed')} value={String(s.completedFull)} />
        <Stat label={t('review.partial')} value={String(s.completedPartial)} />
        <Stat label={t('review.skipped')} value={String(s.skipped)} />
        <Stat label={t('review.missed')} value={String(s.missed)} />
      </Row>
      <Txt variant="small" muted style={{ marginTop: SPACE.md }}>
        {t('review.coverage', { a: s.coverage.daysWithRecords, b: s.coverage.eligibleDays })}
        {s.restDays ? ` · ${t('review.rest')}: ${s.restDays}` : ''}
        {s.pausedDays ? ` · ${t('review.paused')}: ${s.pausedDays}` : ''}
      </Txt>

      {data.alreadyReviewed ? (
        <Card style={{ marginTop: SPACE.xl }}><Txt>{t('review.already')}</Txt></Card>
      ) : (
        <>
          <Section title={t('review.obstacles')}>
            <Row wrap gap={SPACE.sm}>
              {OBSTACLES.map((o) => (
                <Chip key={o} label={t(`review.obstacle.${o}` as StringKey)} selected={obstacles.includes(o)} onPress={() => setObstacles(obstacles.includes(o) ? obstacles.filter((x) => x !== o) : [...obstacles, o])} />
              ))}
            </Row>
          </Section>
          <View style={{ marginTop: SPACE.lg }}>
            <ToggleRow label={t('review.wantsMore')} value={wantsMore} onChange={setWantsMore} />
          </View>
          <Section title={t('review.recommendation')}>
            <Card style={{ gap: SPACE.sm }} accent={actionable ? p.accent : undefined}>
              <Txt>{t(`review.rec.${rec.kind}` as StringKey, { minutes: rec.to.dailyMinutes, count: rec.to.coreCount })}</Txt>
              <Txt variant="caption" muted>{t('review.rule', { rule: rec.rule })}</Txt>
            </Card>
          </Section>
          {data.selectedDimensions.length > 1 ? (
            <Section title={t('review.priority')}>
              <Row wrap gap={SPACE.sm}>
                {data.selectedDimensions.map((d) => (
                  <Chip key={d} dimension={d} label={t(`dim.${d}` as StringKey)} selected={(priority ?? data.selectedDimensions[0]) === d} onPress={() => setPriority(d)} />
                ))}
              </Row>
            </Section>
          ) : null}
          <ErrorNote code={err} />
          <View style={{ gap: SPACE.sm, marginTop: SPACE.xl }}>
            {actionable ? (
              <>
                <Button label={t('review.accept')} onPress={() => save('accepted')} />
                <Button label={t('review.decline')} kind="secondary" onPress={() => save('declined')} />
              </>
            ) : (
              <Button label={t('review.save')} onPress={() => save('declined')} />
            )}
          </View>
        </>
      )}
    </Screen>
  );
}
