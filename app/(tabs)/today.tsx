import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { resumeCampaign } from '@/application/campaigns';
import { updatePreferences } from '@/application/profile';
import { getToday, markAchievementsRevealed, respondToComeback, type TodayView } from '@/application/queries';
import { getSettings } from '@/application/queries';
import { getCatalog } from '@/content/catalog';
import { pick, formatLocalDate, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { HeroBackdrop, Icon, Ring } from '@/ui/art';
import { Button, Card, EmptyState, LoadingBlock, Pill, ProgressBar, Row, Screen, Section, Stat, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { PrimaryQuestCard, QuestRow } from '@/features/QuestViews';
import { RADIUS, SPACE } from '@/ui/theme';

function greetingKey(): StringKey {
  const h = new Date().getHours();
  return h < 12 ? 'today.greeting.morning' : h < 18 ? 'today.greeting.afternoon' : 'today.greeting.evening';
}

function Hero({ v }: { v: TodayView }) {
  const { t, locale, palette: p } = useApp();
  const { width } = useWindowDimensions();
  const template = v.campaign ? getCatalog().campaigns.get(v.campaign.templateId) : null;
  const height = 236;
  const title = v.profile.titlesEnabled && v.profile.title ? t(`title.${v.profile.title}` as StringKey) : null;
  return (
    <View style={{ height, overflow: 'hidden', borderBottomLeftRadius: RADIUS.lg, borderBottomRightRadius: RADIUS.lg }}>
      <HeroBackdrop width={width} height={height} seed={v.campaign?.id ?? 'none'} from={p.heroA} to={p.heroB} line={p.text} glow={p.accent} />
      <View style={{ flex: 1, padding: SPACE.lg, justifyContent: 'space-between' }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt variant="small" muted>{formatLocalDate(locale, v.today, 'long')}</Txt>
            <Txt variant="title" numberOfLines={2}>
              {t(greetingKey())}
              {v.profile.displayName ? `, ${v.profile.displayName}` : ''}
            </Txt>
            {title ? <Pill label={title} color={p.accent} /> : null}
          </View>
          <View accessible accessibilityLabel={`${t('today.level', { n: v.xp.level })}. ${t('today.xpToNext', { n: v.xp.neededForNext, level: v.xp.level + 1 })}`} style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Ring size={76} ratio={v.xp.ratio} color={p.accent} track={p.border} />
            <View style={{ position: 'absolute', alignItems: 'center' }}>
              <Txt variant="caption" muted>{t('today.levelShort')}</Txt>
              <Txt variant="lead" style={{ fontSize: 24 }}>{v.xp.level}</Txt>
            </View>
          </View>
        </Row>
        <View style={{ gap: 6 }}>
          {template && v.campaign ? (
            <Row wrap gap={SPACE.sm}>
              <Txt variant="lead">{pick(template.title, locale)}</Txt>
              <Pill label={t(`journey.phase.${v.campaign.phaseId}` as StringKey)} color={p.accent} />
            </Row>
          ) : null}
          {v.campaign ? <Txt variant="small" muted>{t('today.campaignDay', { day: v.campaign.campaignDay, total: v.campaign.durationDays })}</Txt> : null}
          <ProgressBar ratio={v.xp.ratio} label={t('today.xpToNext', { n: v.xp.neededForNext, level: v.xp.level + 1 })} height={4} />
          <Txt variant="caption" muted>{t('today.xpToNext', { n: v.xp.neededForNext, level: v.xp.level + 1 })}</Txt>
        </View>
      </View>
    </View>
  );
}

export default function Today() {
  const { t, locale, palette: p, run, ctx } = useApp();
  const { data: v, loading } = useQuery(getToday);
  const { data: settings } = useQuery(getSettings);

  useEffect(() => {
    if (v && v.unrevealed.length && ctx) {
      const ids = v.unrevealed;
      const timer = setTimeout(() => void markAchievementsRevealed(ctx, ids), 4000);
      return () => clearTimeout(timer);
    }
  }, [v, ctx]);

  if (v === null) return <Redirect href="/" />; // no profile (after reset or leaving the demo)
  if (loading || !v) return <Screen><LoadingBlock /></Screen>;

  const pendingCore = v.core.filter((q) => q.status === 'pending');
  const primary = pendingCore[0];
  const rest = v.core.filter((q) => q !== primary);
  const allCoreDone = v.core.length > 0 && pendingCore.length === 0;

  return (
    <Screen padded header={<Hero v={v} />}>
      <Row gap={SPACE.sm} style={{ marginTop: SPACE.lg, alignItems: 'stretch' }}>
        <Stat label={t('today.momentum')} value={v.momentum === null ? '—' : `${v.momentum}%`} hint={v.momentum === null ? t('common.notEnoughData') : undefined} />
        <Stat label={t('today.streak')} value={t('today.streakDays', { n: v.streak })} />
        <Stat label="XP" value={`${v.todayNet}`} hint={v.capRemaining > 0 ? t('today.capRemaining', { n: v.capRemaining }) : t('today.capReached')} />
      </Row>

      {v.unrevealed.length > 0 ? (
        <Card onPress={() => router.push('/collection')} accent={p.accent} style={{ marginTop: SPACE.lg }} accessibilityLabel={t('today.unlocked')}>
          <Row gap={SPACE.md}>
            <Icon name="collection" color={p.accent} />
            <View style={{ flex: 1 }}>
              <Txt weight="700">{t('today.unlocked')}</Txt>
              <Txt variant="small" muted>{v.unrevealed.map((id) => t(`ach.${id}` as StringKey)).join(' · ')}</Txt>
            </View>
          </Row>
        </Card>
      ) : null}

      {v.focus ? (
        <Card onPress={() => router.push('/focus')} accent={p.success} style={{ marginTop: SPACE.lg }} accessibilityLabel={t('today.focusRunning')}>
          <Row gap={SPACE.md}>
            <Icon name="clock" color={p.success} />
            <Txt weight="700" style={{ flex: 1 }}>{t('today.focusRunning')}</Txt>
            <Icon name="chevron" color={p.muted} />
          </Row>
        </Card>
      ) : null}

      {!v.campaign ? (
        <View style={{ marginTop: SPACE.xl }}>
          <EmptyState title={t('today.noCampaign')} body={t('today.noCampaignBody')} action={<Button label={t('today.chooseCampaign')} onPress={() => router.push('/journey')} />} />
        </View>
      ) : v.campaign.elapsed ? (
        <View style={{ marginTop: SPACE.xl }}>
          <EmptyState title={t('today.elapsed')} body={t('today.elapsedBody')} action={<Button label={t('today.finish')} onPress={() => router.push('/finish')} />} />
        </View>
      ) : v.campaign.notStarted ? (
        <View style={{ marginTop: SPACE.xl }}>
          <EmptyState title={t('today.notStarted')} body={t('today.notStartedBody')} action={<Button label={t('tabs.journey')} kind="secondary" onPress={() => router.push('/journey')} />} />
        </View>
      ) : v.dayKind === 'paused' ? (
        <View style={{ marginTop: SPACE.xl }}>
          <EmptyState title={t('today.pausedDay')} body={t('today.pausedBody')} action={<Button label={t('today.resume')} onPress={async () => void (await run((c) => resumeCampaign(c)))} />} />
        </View>
      ) : v.dayKind === 'rest' ? (
        <View style={{ marginTop: SPACE.xl }}>
          <EmptyState title={t('today.restDay')} body={t('today.restBody')} />
        </View>
      ) : (
        <>
          {v.comeback ? (
            <Card style={{ marginTop: SPACE.xl, gap: SPACE.sm }} accent={p.success}>
              <Txt variant="lead">{t('today.comeback.title')}</Txt>
              <Txt muted>{t('today.comeback.body')}</Txt>
              <Button label={t('today.comeback.accept')} onPress={async () => void (await run((c) => respondToComeback(c, true)))} />
              {settings ? (
                <Button
                  label={t('today.comeback.reduce')}
                  kind="secondary"
                  onPress={async () => {
                    await run(async (c) => {
                      await updatePreferences(c, { dailyMinutes: Math.max(5, Math.round(settings.prefs.daily_minutes * 0.75)) });
                      await respondToComeback(c, true);
                    });
                  }}
                />
              ) : null}
              <Button label={t('today.comeback.dismiss')} kind="ghost" compact onPress={async () => void (await run((c) => respondToComeback(c, false)))} />
            </Card>
          ) : null}

          <View style={{ marginTop: SPACE.xl }}>
            {primary ? (
              <PrimaryQuestCard quest={primary} />
            ) : allCoreDone ? (
              <Card style={{ gap: SPACE.sm }} accent={p.success}>
                <Row gap={SPACE.sm}>
                  <Icon name="check" color={p.success} />
                  <Txt variant="lead" style={{ flex: 1 }}>{t('today.allDone')}</Txt>
                </Row>
                <Txt muted>{t('today.allDoneBody')}</Txt>
              </Card>
            ) : null}
          </View>

          {v.core.length > 0 ? (
            <View style={{ marginTop: SPACE.md, gap: 6 }}>
              <ProgressBar ratio={v.coreMinutesPlanned ? v.coreMinutesDone / v.coreMinutesPlanned : 0} color={p.success} label={t('today.timeBudget', { done: v.coreMinutesDone, total: v.coreMinutesPlanned })} height={6} />
              <Txt variant="caption" muted>{t('today.timeBudget', { done: v.coreMinutesDone, total: v.coreMinutesPlanned })}</Txt>
            </View>
          ) : null}

          {rest.length > 0 ? (
            <Section title={t('today.remaining')}>
              {rest.map((q) => <QuestRow key={q.id} quest={q} />)}
            </Section>
          ) : null}

          {v.optional.length > 0 ? (
            <Section title={t('today.optional')}>
              {v.optional.map((q) => <QuestRow key={q.id} quest={q} />)}
            </Section>
          ) : null}

          <Row gap={SPACE.sm} style={{ marginTop: SPACE.lg }}>
            {!v.focus ? <Button label={t('today.focus')} kind="secondary" icon="clock" style={{ flex: 1 }} onPress={() => router.push('/focus')} /> : null}
            <Button label={t('today.history')} kind="ghost" icon="history" style={{ flex: 1 }} onPress={() => router.push('/history')} />
          </Row>

          {v.nextMilestone ? (
            <Card style={{ marginTop: SPACE.lg }}>
              <Row gap={SPACE.md}>
                <Icon name="target" color={p.accent} />
                <View style={{ flex: 1 }}>
                  <Txt variant="small" weight="700">{t('today.milestone')}</Txt>
                  <Txt variant="small" muted>
                    {v.nextMilestone.daysAway === 0
                      ? t('today.milestoneToday', { phase: t(`journey.phase.${v.nextMilestone.phaseId}` as StringKey) })
                      : t('today.milestoneIn', { phase: t(`journey.phase.${v.nextMilestone.phaseId}` as StringKey), n: v.nextMilestone.daysAway })}
                  </Txt>
                </View>
              </Row>
            </Card>
          ) : null}
        </>
      )}

      {v.backlog.length > 0 ? (
        <Section title={t('today.backlog')}>
          <Txt variant="small" muted style={{ marginBottom: SPACE.sm }}>{t('today.backlogBody')}</Txt>
          {v.backlog.map((q) => <QuestRow key={q.id} quest={q} showDate dateLabel={formatLocalDate(locale, q.localDate, 'weekday')} />)}
        </Section>
      ) : null}

      {v.reviewAvailable ? (
        <Card onPress={() => router.push('/review')} style={{ marginTop: SPACE.lg }} accessibilityLabel={t('today.review')}>
          <Row gap={SPACE.md}>
            <Icon name="progress" color={p.accent} />
            <View style={{ flex: 1 }}>
              <Txt weight="700">{t('today.review')}</Txt>
              <Txt variant="small" muted>{t('today.reviewBody')}</Txt>
            </View>
            <Icon name="chevron" color={p.muted} />
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
