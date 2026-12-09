import { useRef, useState } from 'react';
import { View } from 'react-native';
import { getHistory } from '@/application/queries';
import { undoQuest } from '@/application/quests';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Button, Card, ErrorNote, LoadingBlock, Pill, Row, Screen, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { newOperationId, StatusMark } from '@/features/QuestViews';
import { SPACE } from '@/ui/theme';

export default function History() {
  const { t, locale, palette: p, run } = useApp();
  const { data, reload } = useQuery((ctx) => getHistory(ctx, 30));
  const [err, setErr] = useState<string | null>(null);
  const ops = useRef(new Map<string, string>());

  const undo = async (questId: string) => {
    if (!ops.current.has(questId)) ops.current.set(questId, newOperationId());
    const r = await run((ctx) => undoQuest(ctx, { questId, operationId: ops.current.get(questId)! }));
    if (!r.ok) setErr(r.error);
    else ops.current.delete(questId);
    await reload();
  };

  return (
    <Screen back title={t('history.title')}>
      <Txt variant="small" muted>{t('history.undoHint')}</Txt>
      <ErrorNote code={err} />
      {!data ? <LoadingBlock /> : null}
      {data && data.every((d) => d.quests.length === 0 && d.dayKind === 'eligible') ? <Txt muted style={{ marginTop: SPACE.lg }}>{t('history.empty')}</Txt> : null}
      {data?.map((day) => (
        <View key={day.date} style={{ marginTop: SPACE.lg }}>
          <Row gap={SPACE.sm} style={{ marginBottom: SPACE.sm }}>
            <Txt weight="700">{formatLocalDate(locale, day.date, 'long')}</Txt>
            {day.dayKind !== 'eligible' ? <Pill label={day.dayKind === 'rest' ? t('history.rest') : t('history.paused')} /> : null}
          </Row>
          {day.quests.map((q) => (
            <Card key={q.id} style={{ marginBottom: SPACE.sm, paddingVertical: SPACE.md }}>
              <Row gap={SPACE.md}>
                <StatusMark status={q.status} size={24} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt weight="600">{pick(q.title, locale)}</Txt>
                  <Txt variant="caption" muted>
                    {t(`quest.status.${q.status}` as StringKey)} · {t(`dim.${q.dimension}` as StringKey)}
                    {q.awarded !== null ? ` · +${q.awarded} XP` : ''}
                    {q.backfilled ? ` · ${t('quest.backfilled', { date: formatLocalDate(locale, q.localDate) })}` : ''}
                    {q.adapted ? ` · ${t('quest.minimal')}` : ''}
                  </Txt>
                </View>
                {q.canUndo ? <Button label={t('quest.undo')} kind="ghost" compact icon="undo" onPress={() => undo(q.id)} /> : null}
              </Row>
            </Card>
          ))}
        </View>
      ))}
      <View style={{ height: SPACE.lg }} />
      <Txt variant="caption" color={p.muted}>{t('profile.disclaimer')}</Txt>
    </Screen>
  );
}
