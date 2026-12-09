import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { abandonCampaign, getCampaignTimeline, pauseCampaign, resumeCampaign, setRestDay } from '@/application/campaigns';
import { getCatalog } from '@/content/catalog';
import { addDays } from '@/domain/dates';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Icon } from '@/ui/art';
import { Button, Card, confirm, ErrorNote, LoadingBlock, Pill, ProgressBar, Row, Screen, Section, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { RADIUS, SPACE } from '@/ui/theme';

export default function Journey() {
  const { t, locale, palette: p, run } = useApp();
  const { data: tl, loading } = useQuery((ctx) => getCampaignTimeline(ctx, locale), [locale]);
  const catalog = getCatalog();
  const [err, setErr] = useState<string | null>(null);

  const act = async (fn: Parameters<typeof run>[0]) => {
    setErr(null);
    const r = await run(fn);
    if (!r.ok) setErr(r.error);
  };

  const template = tl ? catalog.campaigns.get(tl.templateId) : null;

  return (
    <Screen title={t('journey.title')}>
      {loading ? <LoadingBlock /> : null}
      {tl && template ? (
        <>
          <Card style={{ gap: SPACE.md }}>
            <Row>
              <Txt variant="lead" style={{ flex: 1 }}>{pick(template.title, locale)}</Txt>
              {tl.status === 'paused' ? <Pill label={t('today.pausedDay')} color={p.warning} /> : null}
            </Row>
            <Txt variant="small" muted>{pick(template.description, locale)}</Txt>
            <ProgressBar ratio={tl.campaignDay / tl.durationDays} label={t('today.campaignDay', { day: tl.campaignDay, total: tl.durationDays })} />
            <Row wrap gap={SPACE.md}>
              <Txt variant="small">{t('today.campaignDay', { day: tl.campaignDay, total: tl.durationDays })}</Txt>
              <Txt variant="small" muted>
                {tl.projectedEnd ? t('journey.ends', { date: formatLocalDate(locale, tl.projectedEnd, 'long') }) : t('journey.endsOpen')}
              </Txt>
              {tl.pausedDays > 0 ? <Txt variant="small" muted>{t('journey.pausedDays', { n: tl.pausedDays })}</Txt> : null}
            </Row>
          </Card>

          <Section title={t('campaign.phases')}>
            <View style={{ gap: SPACE.sm }}>
              {tl.phases.map((ph) => (
                <View key={ph.id} style={{ flexDirection: 'row', gap: SPACE.md, alignItems: 'stretch' }}>
                  <View style={{ width: 6, borderRadius: RADIUS.pill, backgroundColor: ph.current ? p.accent : p.border }} />
                  <View style={{ flex: 1, paddingVertical: SPACE.sm, gap: 2 }}>
                    <Row gap={SPACE.sm}>
                      <Txt weight="700">{t(`journey.phase.${ph.id}` as StringKey)}</Txt>
                      {ph.current ? <Pill label={t('journey.current')} color={p.accent} /> : null}
                    </Row>
                    <Txt variant="small" muted>{t('journey.days', { a: ph.startDay, b: ph.endDay })}</Txt>
                    {ph.milestoneIds.length ? (
                      <Row gap={6}>
                        <Icon name="target" color={p.muted} size={14} />
                        <Txt variant="caption" muted>
                          {ph.milestoneIds.map((m) => pick(catalog.quests.get(m)?.title, locale)).join(', ')} · {t('common.dayN', { n: ph.endDay })}
                        </Txt>
                      </Row>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </Section>

          {tl.upcoming.length > 0 ? (
            <Section title={t('journey.upcoming')}>
              {tl.upcoming.map((d) => (
                <Card key={d.date} style={{ marginBottom: SPACE.sm, gap: SPACE.sm }}>
                  <Row>
                    <Txt weight="700" style={{ flex: 1 }}>{d.date === addDays(tl.today, 1) ? t('common.tomorrow') : formatLocalDate(locale, d.date, 'long')}</Txt>
                    {d.kind !== 'eligible' ? <Pill label={d.kind === 'rest' ? t('history.rest') : t('history.paused')} /> : null}
                  </Row>
                  {d.quests.map((q) => (
                    <Row key={q.id} gap={SPACE.sm}>
                      <Txt variant="small" muted style={{ width: 70 }}>{q.isCore ? t('common.core') : t('common.optional')}</Txt>
                      <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>{q.title}</Txt>
                      <Button label={t('common.details')} kind="ghost" compact onPress={() => router.push(`/quest/${q.id}`)} />
                    </Row>
                  ))}
                </Card>
              ))}
            </Section>
          ) : null}

          <Section title={t('profile.plan')}>
            <View style={{ gap: SPACE.sm }}>
              {tl.status === 'active' ? (
                <>
                  <Button
                    label={t('journey.restToday')}
                    kind="secondary"
                    icon="leaf"
                    onPress={async () => {
                      if (await confirm(t('journey.restToday'), t('journey.restConfirm'), t('common.confirm'), t('common.cancel')))
                        await act((c) => setRestDay(c, tl.today, true));
                    }}
                  />
                  <Button
                    label={t('journey.restTomorrow')}
                    kind="secondary"
                    icon="leaf"
                    onPress={async () => {
                      if (await confirm(t('journey.restTomorrow'), t('journey.restConfirm'), t('common.confirm'), t('common.cancel')))
                        await act((c) => setRestDay(c, addDays(tl.today, 1), true));
                    }}
                  />
                  <Button
                    label={t('journey.pause')}
                    kind="secondary"
                    icon="pause"
                    onPress={async () => {
                      if (await confirm(t('journey.pause'), t('journey.pauseConfirm'), t('common.confirm'), t('common.cancel'))) await act((c) => pauseCampaign(c));
                    }}
                  />
                </>
              ) : (
                <Button label={t('journey.resume')} icon="play" onPress={() => act((c) => resumeCampaign(c))} />
              )}
              {tl.elapsed ? <Button label={t('today.finish')} onPress={() => router.push('/finish')} /> : null}
              <Button
                label={t('journey.endEarly')}
                kind="danger"
                onPress={async () => {
                  if (await confirm(t('journey.endEarly'), t('journey.endEarlyConfirm'), t('common.confirm'), t('common.cancel'), true)) await act((c) => abandonCampaign(c));
                }}
              />
            </View>
            <ErrorNote code={err} />
          </Section>
        </>
      ) : !loading ? (
        <Card>
          <Txt variant="lead">{t('today.noCampaign')}</Txt>
          <Txt muted>{t('today.noCampaignBody')}</Txt>
        </Card>
      ) : null}

      <Section title={t('journey.library')}>
        {catalog.campaignList.map((c) => (
          <Card key={c.id} onPress={() => router.push(`/campaign/${c.id}`)} style={{ marginBottom: SPACE.sm }} accent={tl?.templateId === c.id ? p.accent : undefined} accessibilityLabel={pick(c.title, locale)}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt weight="700">{pick(c.title, locale)}</Txt>
                <Txt variant="small" muted>
                  {t('onb.campaign.days', { n: c.duration_days })} · {c.dimensions.map((d) => t(`dim.${d}` as StringKey)).join(' · ')}
                </Txt>
              </View>
              <Icon name="chevron" color={p.muted} />
            </Row>
          </Card>
        ))}
      </Section>
    </Screen>
  );
}
