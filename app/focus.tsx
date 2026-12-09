import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { discardFocus, finishFocus, getActiveFocus, pauseFocus, resumeFocus, startFocus, type FocusView } from '@/application/focus';
import { getQuestDetail } from '@/application/quests';
import { elapsedMs, formatDuration } from '@/domain/focus';
import { pick } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { Ring } from '@/ui/art';
import { Button, Card, ErrorNote, Screen, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

export default function Focus() {
  const params = useLocalSearchParams<{ questId?: string }>();
  const { t, locale, palette: p, run } = useApp();
  const { data: active, reload } = useQuery(getActiveFocus);
  const questId = active?.questId ?? (params.questId ? String(params.questId) : null);
  const { data: quest } = useQuery((ctx) => (questId ? getQuestDetail(ctx, questId) : Promise.resolve(null)), [questId]);
  const [now, setNow] = useState(() => Date.now());
  const [finished, setFinished] = useState<FocusView | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (active?.status !== 'running') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active?.status]);

  // Display is derived from persisted timestamps (never accumulated ticks); the interval only re-renders.
  const live = active ? elapsedMs({ status: active.status, accumulatedMs: active.accumulatedMs, activeSinceMs: active.activeSinceMs }, now) : 0;

  const act = async <T,>(fn: Parameters<typeof run<T>>[0]) => {
    setErr(null);
    const r = await run(fn);
    if (!r.ok) setErr(r.error);
    await reload();
    setNow(Date.now());
    return r;
  };

  const targetMs = (quest?.minutes ?? 25) * 60_000;
  const display = finished ? finished.elapsedMs : live;

  return (
    <Screen back title={t('focus.title')}>
      <Txt muted>{quest ? t('focus.linked', { title: pick(quest.title, locale) }) : t('focus.free')}</Txt>
      <View style={{ alignItems: 'center', marginVertical: SPACE.xxl }} accessible accessibilityLabel={`${formatDuration(display)}${active ? `, ${active.status === 'running' ? t('focus.running') : t('focus.paused')}` : ''}`}>
        <Ring size={240} ratio={display / targetMs} color={active?.status === 'paused' ? p.warning : p.accent} track={p.elevated} stroke={10} />
        <View style={{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' }}>
          <Txt variant="display" style={{ fontSize: 48, lineHeight: 56, fontVariant: ['tabular-nums'] }}>{formatDuration(display)}</Txt>
          {active ? <Txt muted>{active.status === 'running' ? t('focus.running') : t('focus.paused')}</Txt> : null}
          {quest ? <Txt variant="caption" muted>{t('common.minutes', { n: quest.minutes })}</Txt> : null}
        </View>
      </View>

      {finished ? (
        <Card accent={p.success} style={{ gap: SPACE.md }}>
          <Txt>{t('focus.finished', { time: formatDuration(finished.elapsedMs) })}</Txt>
          {finished.questId ? <Button label={t('focus.logQuest')} onPress={() => router.replace(`/quest/${finished.questId}`)} /> : <Button label={t('common.close')} onPress={() => router.back()} />}
        </Card>
      ) : !active ? (
        <Button label={t('focus.start')} icon="play" onPress={() => act((c) => startFocus(c, questId))} />
      ) : (
        <View style={{ gap: SPACE.sm }}>
          {active.status === 'running' ? (
            <Button label={t('focus.pause')} icon="pause" kind="secondary" onPress={() => act((c) => pauseFocus(c))} />
          ) : (
            <Button label={t('focus.resume')} icon="play" kind="secondary" onPress={() => act((c) => resumeFocus(c))} />
          )}
          <Button
            label={t('focus.finish')}
            icon="check"
            onPress={async () => {
              const r = await act((c) => finishFocus(c));
              if (r.ok) setFinished(r.value as FocusView);
            }}
          />
          <Button label={t('focus.discard')} kind="ghost" onPress={() => act((c) => discardFocus(c))} />
        </View>
      )}
      <ErrorNote code={err} />
      <Txt variant="caption" muted style={{ marginTop: SPACE.xl }}>{t('focus.background')}</Txt>
    </Screen>
  );
}
