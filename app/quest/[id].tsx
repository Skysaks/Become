import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { getQuestDetail, rescheduleFutureQuest, setAlternative, skipQuest, undoQuest } from '@/application/quests';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Icon } from '@/ui/art';
import { Button, Card, Chip, Divider, ErrorNote, Field, LoadingBlock, Pill, Row, Screen, Section, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { newOperationId, QuestMeta, useCompleteQuest } from '@/features/QuestViews';
import { SPACE } from '@/ui/theme';

export default function QuestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, palette: p, run } = useApp();
  const { data: q, error, reload } = useQuery((ctx) => getQuestDetail(ctx, String(id)), [id]);
  const complete = useCompleteQuest();
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [moving, setMoving] = useState(false);
  const ops = useRef(new Map<string, string>());
  const opFor = (k: string) => {
    if (!ops.current.has(k)) ops.current.set(k, newOperationId());
    return ops.current.get(k)!;
  };

  if (error) return <Screen back title={t('quest.criterion')}><ErrorNote code="not_found" /></Screen>;
  if (!q) return <Screen back><LoadingBlock /></Screen>;

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, opKey?: string) => {
    setErr(null);
    const r = await fn();
    if (!r.ok) setErr(r.error ?? 'generic');
    else if (opKey) ops.current.delete(opKey);
    await reload();
  };

  const reason = q.kind === 'milestone' ? t('quest.reasonMilestone') : q.isCore ? t('quest.reasonCore') : t('quest.reasonOptional');
  const isToday = q.localDate === q.today;

  return (
    <Screen back>
      <View style={{ gap: SPACE.md }}>
        <Row wrap gap={SPACE.sm}>
          <Pill label={q.isCore ? t('common.core') : t('common.optional')} color={q.isCore ? p.accent : p.muted} />
          <Pill label={t(`quest.status.${q.status}` as StringKey)} color={q.status === 'completed' ? p.success : q.status === 'partial' ? p.warning : p.muted} />
          {!isToday ? <Pill label={t('quest.scheduledFor', { date: formatLocalDate(locale, q.localDate, 'weekday') })} /> : null}
        </Row>
        <Txt variant="title">{pick(q.title, locale)}</Txt>
        <QuestMeta dimension={q.dimension} minutes={q.minutes} effort={q.effort} />
        <Txt variant="small" color={p.accent}>{t('quest.xpPotential', q.potentialXp)}</Txt>
      </View>

      <Section title={t('quest.criterion')}>
        <Card style={{ gap: SPACE.sm }}>
          <Txt>{pick(q.criterion, locale)}</Txt>
          {q.adapted && q.originalCriterion ? (
            <>
              <Divider />
              <Txt variant="caption" color={p.warning}>{t('quest.adapted')}</Txt>
              <Txt variant="small" muted>{t('quest.originalTarget')}: {pick(q.originalCriterion, locale)}</Txt>
            </>
          ) : null}
        </Card>
      </Section>

      <Section title={t('quest.why')}>
        <Txt muted>{reason}</Txt>
        <Row gap={SPACE.lg} wrap style={{ marginTop: SPACE.md }}>
          <Txt variant="small" muted>{t('quest.evidence')}: {t(`quest.evidence.${q.evidenceKind}` as StringKey)}</Txt>
        </Row>
        {q.safetyNote ? (
          <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm, alignItems: 'flex-start' }}>
            <Icon name="leaf" color={p.success} size={18} />
            <Txt variant="small" muted style={{ flex: 1 }}>{t('quest.safety')}: {pick(q.safetyNote, locale)}</Txt>
          </Row>
        ) : null}
      </Section>

      {q.completion ? (
        <Card style={{ marginTop: SPACE.xl, gap: 4 }} accent={p.success}>
          <Txt weight="700" color={p.success}>
            {q.completion.amount < q.completion.requested
              ? t('quest.awardedCapped', { n: q.completion.amount, requested: q.completion.requested })
              : t('quest.awarded', { n: q.completion.amount })}
          </Txt>
          {q.completion.backfilled ? <Txt variant="small" muted>{t('quest.backfilled', { date: formatLocalDate(locale, q.localDate) })}</Txt> : null}
          {q.completion.note ? <Txt variant="small" muted>“{q.completion.note}”</Txt> : null}
        </Card>
      ) : null}

      <ErrorNote code={err} />

      <View style={{ gap: SPACE.sm, marginTop: SPACE.xl }}>
        {q.canLog ? (
          <>
            <Field label={t('quest.note')} value={note} onChangeText={setNote} maxLength={500} multiline />
            <Button label={t('quest.complete')} icon="check" onPress={() => act(() => complete(q.id, 'full', note))} />
            <Button label={t('quest.partial')} kind="secondary" onPress={() => act(() => complete(q.id, 'partial', note))} />
            {q.alternative && q.status === 'pending' ? (
              <Button label={t('quest.useMinimal', { n: q.alternative.minutes })} kind="secondary" onPress={() => act(() => run((c) => setAlternative(c, { questId: q.id, useAlternative: true })))} accessibilityHint={pick(q.alternative.criterion, locale)} />
            ) : null}
            {q.adapted && q.status === 'pending' ? (
              <Button label={t('quest.useFull')} kind="ghost" onPress={() => act(() => run((c) => setAlternative(c, { questId: q.id, useAlternative: false })))} />
            ) : null}
            <Button label={t('quest.startFocus')} kind="ghost" icon="clock" onPress={() => router.push({ pathname: '/focus', params: { questId: q.id } })} />
            <Button label={t('quest.skip')} kind="ghost" icon="skip" onPress={() => act(() => run((c) => skipQuest(c, { questId: q.id, operationId: opFor('skip') })), 'skip')} />
          </>
        ) : q.logBlockedReason && q.status === 'pending' ? (
          <Txt variant="small" muted>{t(`error.${q.logBlockedReason}` as StringKey)}</Txt>
        ) : null}

        {q.alternative && q.status === 'pending' && !q.canLog && q.logBlockedReason === 'future_completion' ? (
          <Button label={t('quest.useMinimal', { n: q.alternative.minutes })} kind="secondary" onPress={() => act(() => run((c) => setAlternative(c, { questId: q.id, useAlternative: true })))} />
        ) : null}

        {q.canReschedule ? (
          moving ? (
            <Card style={{ gap: SPACE.sm }}>
              <Txt weight="700">{t('quest.moveTo')}</Txt>
              <Row wrap gap={SPACE.sm}>
                {q.rescheduleTargets.map((d) => (
                  <Chip
                    key={d}
                    label={formatLocalDate(locale, d, 'weekday')}
                    onPress={() =>
                      act(async () => {
                        const r = await run((c) => rescheduleFutureQuest(c, { questId: q.id, targetDate: d }));
                        if (r.ok) router.back();
                        return r;
                      })
                    }
                  />
                ))}
              </Row>
            </Card>
          ) : (
            <Button label={t('quest.reschedule')} kind="ghost" onPress={() => setMoving(true)} />
          )
        ) : null}

        {q.canUndo ? (
          <Button label={t('quest.undo')} kind="danger" icon="undo" onPress={() => act(() => run((c) => undoQuest(c, { questId: q.id, operationId: opFor('undo') })), 'undo')} accessibilityHint={t('history.undoHint')} />
        ) : null}
      </View>
    </Screen>
  );
}
