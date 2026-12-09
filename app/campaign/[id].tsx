import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { startCampaign } from '@/application/campaigns';
import { getSettings, getToday } from '@/application/queries';
import { getCatalog } from '@/content/catalog';
import { addDays, localDateOf } from '@/domain/dates';
import { EMPTY_HISTORY, planDay, type PlannedQuest } from '@/domain/planner';
import type { Dimension } from '@/domain/types';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Button, Card, Chip, confirm, ErrorNote, Pill, Row, Screen, Section, Segmented, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

export default function CampaignDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, palette: p, run, deviceTimeZone } = useApp();
  const catalog = getCatalog();
  const c = catalog.campaigns.get(String(id));
  const { data: today } = useQuery(getToday);
  const { data: settings } = useQuery(getSettings);
  const [startToday, setStartToday] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [openedAt] = useState(() => Date.now());
  const dims: Dimension[] = useMemo(() => (settings?.dimensions.length ? settings.dimensions : (c?.dimensions ?? [])), [settings, c]);
  const preview = useMemo(() => {
    if (!c) return [];
    const today0 = localDateOf(openedAt, deviceTimeZone);
    const start = startToday ? today0 : addDays(today0, 1);
    // Approximate preview: same deterministic planner with your preferences and repetition limits applied across the week.
    const counts: Record<string, number> = {};
    const out: { date: string; quests: PlannedQuest[] }[] = [];
    let yesterday: string[] = [];
    for (let d = 1; d <= Math.min(7, c.duration_days); d++) {
      const date = addDays(start, d - 1);
      const plan = planDay({
        campaign: c,
        catalog,
        campaignDay: d,
        localDate: date,
        prefs: {
          dailyMinutes: settings?.prefs.daily_minutes ?? c.default_daily_minutes,
          coreCount: settings?.prefs.core_count ?? c.default_core_count,
          selectedDimensions: dims,
          exclusions: settings?.exclusions ?? [],
        },
        history: { ...EMPTY_HISTORY, plannedLast6Days: { ...counts }, yesterdayTemplates: yesterday },
        seed: 'preview',
      });
      yesterday = [...plan.core, ...plan.optional].map((q) => q.templateId);
      for (const q of [...plan.core, ...plan.optional]) counts[q.templateId] = (counts[q.templateId] ?? 0) + 1;
      out.push({ date, quests: plan.core });
    }
    return out;
  }, [c, catalog, settings, dims, deviceTimeZone, openedAt, startToday]);

  if (!c) return <Screen back><ErrorNote code="unknown_campaign_template" /></Screen>;

  const isActive = today?.campaign?.templateId === c.id;
  const hasActive = !!today?.campaign;

  const start = async () => {
    setErr(null);
    if (hasActive && !(await confirm(t('campaign.replace'), t('campaign.replaceConfirm'), t('common.confirm'), t('common.cancel'), true))) return;
    const r = await run((ctx) => startCampaign(ctx, { templateId: c.id, startToday, replace: hasActive }));
    if (!r.ok) return setErr(r.error);
    router.replace('/today');
  };

  return (
    <Screen back>
      <Txt variant="title">{pick(c.title, locale)}</Txt>
      <Txt muted style={{ marginTop: SPACE.sm }}>{pick(c.description, locale)}</Txt>
      <Row wrap gap={SPACE.sm} style={{ marginTop: SPACE.md }}>
        {c.dimensions.map((d) => <Chip key={d} dimension={d} label={t(`dim.${d}` as StringKey)} />)}
      </Row>
      <Row gap={SPACE.lg} wrap style={{ marginTop: SPACE.lg }}>
        <Txt variant="small">{t('campaign.duration')}: {t('onb.campaign.days', { n: c.duration_days })}</Txt>
        <Txt variant="small">{t('campaign.dailyTime')}: {t('common.minutes', { n: c.default_daily_minutes })}</Txt>
      </Row>

      <Section title={t('campaign.audience')}>
        <Txt muted>{t('campaign.audienceBody')}</Txt>
      </Section>
      <Section title={t('campaign.phases')}>
        {c.phases.map((ph) => (
          <Card key={ph.id} style={{ marginBottom: SPACE.sm, gap: 4 }}>
            <Row>
              <Txt weight="700" style={{ flex: 1 }}>{t(`journey.phase.${ph.id}` as StringKey)}</Txt>
              <Txt variant="small" muted>{t('journey.days', { a: ph.start_day, b: ph.end_day })}</Txt>
            </Row>
            <Txt variant="small" muted>{ph.quest_ids.map((q) => pick(catalog.quests.get(q)?.title, locale)).join(' · ')}</Txt>
            {ph.milestone_ids.length ? <Pill label={`${t('today.milestone')}: ${ph.milestone_ids.map((m) => pick(catalog.quests.get(m)?.title, locale)).join(', ')}`} color={p.accent} /> : null}
          </Card>
        ))}
      </Section>
      <Section title={t('campaign.outcomes')}>
        <Txt muted>{t('campaign.outcomesBody')}</Txt>
      </Section>
      <Section title={t('campaign.preview')}>
        {preview.map((d, i) => (
          <View key={d.date} style={{ marginBottom: SPACE.sm }}>
            <Txt variant="small" weight="700">{t('common.dayN', { n: i + 1 })} · {formatLocalDate(locale, d.date, 'weekday')}</Txt>
            <Txt variant="small" muted>{d.quests.map((q) => `${pick(q.title, locale)} (${t('common.minutes', { n: q.minutes })})`).join(' · ')}</Txt>
          </View>
        ))}
      </Section>

      <View style={{ marginTop: SPACE.xl, gap: SPACE.md }}>
        {isActive ? (
          <Card><Txt weight="700" color={p.accent}>{t('campaign.active')}</Txt></Card>
        ) : (
          <>
            <Segmented label={t('onb.preview.title')} value={startToday ? 'today' : 'tomorrow'} onChange={(v) => setStartToday(v === 'today')} options={[{ value: 'today', label: t('onb.preview.startToday') }, { value: 'tomorrow', label: t('onb.preview.startTomorrow') }]} />
            <Button label={hasActive ? t('campaign.replace') : t('campaign.start')} onPress={start} />
          </>
        )}
        <ErrorNote code={err} />
      </View>
    </Screen>
  );
}
