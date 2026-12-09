import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { finishCampaign, getFinishPreview, type CampaignArchive } from '@/application/campaigns';
import { getCatalog } from '@/content/catalog';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Button, Card, ErrorNote, LoadingBlock, Row, Screen, Stat, Txt, useCelebrate } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

export default function Finish() {
  const { t, locale, palette: p, run } = useApp();
  const celebrate = useCelebrate();
  const { data, error } = useQuery(getFinishPreview);
  const [closed, setClosed] = useState<CampaignArchive | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (error) return <Screen back title={t('finish.title')}><ErrorNote code="no_campaign" /></Screen>;
  if (!data) return <Screen back title={t('finish.title')}><LoadingBlock /></Screen>;
  const a = closed ?? data.archive;
  const tpl = getCatalog().campaigns.get(a.templateId);

  return (
    <Screen back title={t('finish.title')}>
      <Txt variant="lead">{pick(tpl?.title, locale)}</Txt>
      <Txt muted style={{ marginTop: SPACE.sm }}>{formatLocalDate(locale, a.startDate)} – {formatLocalDate(locale, a.endDate)}</Txt>
      <Txt muted style={{ marginTop: SPACE.md }}>{t('finish.body')}</Txt>
      <Row gap={SPACE.sm} style={{ marginTop: SPACE.lg, alignItems: 'stretch' }}>
        <Stat label={t('finish.adherence')} value={`${a.coreFull}/${a.coreDue}`} hint={a.adherence === null ? t('common.notEnoughData') : `${Math.round(a.adherence * 100)}%`} />
        <Stat label={t('finish.milestones')} value={`${a.milestonesCompleted}/${a.milestonesOffered}`} />
      </Row>
      <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm, alignItems: 'stretch' }}>
        <Stat label={t('finish.xp')} value={String(a.xpEarned)} />
        <Stat label={t('finish.paused')} value={String(a.pausedDays)} />
      </Row>
      <Card style={{ marginTop: SPACE.lg, gap: 4 }}>
        {Object.entries(a.dimensions).map(([d, n]) => (
          <Row key={d}>
            <Txt variant="small" style={{ flex: 1 }}>{t(`dim.${d}` as StringKey)}</Txt>
            <Txt variant="small" muted>{t('common.xp', { n: n ?? 0 })}</Txt>
          </Row>
        ))}
      </Card>
      <ErrorNote code={err} />
      <View style={{ marginTop: SPACE.xl, gap: SPACE.sm }}>
        {closed ? (
          <>
            <Card accent={p.success}><Txt>{t('finish.closed')}</Txt></Card>
            <Button label={t('finish.next')} onPress={() => router.replace('/journey')} />
          </>
        ) : data.elapsed ? (
          <Button
            label={t('finish.close')}
            onPress={async () => {
              const r = await run((c) => finishCampaign(c));
              if (!r.ok) return setErr(r.error);
              setClosed(r.value.archive);
              if (r.value.unlocked.length) celebrate({ title: t('today.unlocked'), subtitle: r.value.unlocked.map((id) => t(`ach.${id}` as StringKey)).join(', ') });
            }}
          />
        ) : (
          <Txt muted>{t('finish.notElapsed')}</Txt>
        )}
      </View>
    </Screen>
  );
}
