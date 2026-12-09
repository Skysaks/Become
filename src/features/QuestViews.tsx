import { router } from 'expo-router';
import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { completeQuest } from '@/application/quests';
import type { QuestCard } from '@/application/queries';
import type { Dimension, Effort, QuestStatus } from '@/domain/types';
import { pick, type StringKey } from '@/i18n';
import { successHaptic } from '@/integrations/haptics';
import { useApp } from '@/ui/AppProvider';
import { DimensionGlyph, Icon } from '@/ui/art';
import { Button, Card, Pill, Row, Txt, useCelebrate, useDimColor } from '@/ui/components';
import { MIN_TOUCH, RADIUS, SPACE } from '@/ui/theme';

export function newOperationId(): string {
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Hook returning a completion handler with a stable operation id per intent (duplicate taps => one award). */
export function useCompleteQuest() {
  const { run, t } = useApp();
  const celebrate = useCelebrate();
  const opIds = useRef(new Map<string, string>());
  return async (questId: string, quality: 'full' | 'partial' = 'full', note?: string | null) => {
    const key = `${questId}:${quality}`;
    if (!opIds.current.has(key)) opIds.current.set(key, newOperationId());
    const r = await run((ctx) => completeQuest(ctx, { questId, quality, operationId: opIds.current.get(key)!, note }));
    if (r.ok) {
      opIds.current.delete(key);
      successHaptic();
      const v = r.value;
      if (v.levelAfter > v.levelBefore) celebrate({ title: t('quest.levelUp', { n: v.levelAfter }), subtitle: t('quest.celebrate', { n: v.awarded }), levelUp: true });
      else celebrate({ title: v.awarded > 0 ? t('quest.celebrate', { n: v.awarded }) : t('quest.celebrateZero'), subtitle: v.unlocked.length ? `${t('today.unlocked')}: ${v.unlocked.map((id) => t(`ach.${id}` as StringKey)).join(', ')}` : undefined });
    }
    return r;
  };
}

export function StatusMark({ status, size = 28 }: { status: QuestStatus; size?: number }) {
  const { palette: p } = useApp();
  const done = status === 'completed';
  const partial = status === 'partial';
  const muted = status === 'skipped' || status === 'expired' || status === 'rescheduled';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1.5,
        borderColor: done ? p.success : partial ? p.warning : muted ? p.border : p.muted,
        backgroundColor: done ? p.success : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {done ? <Icon name="check" color={p.canvas} size={size * 0.62} strokeWidth={2.4} /> : null}
      {partial ? <Icon name="minus" color={p.warning} size={size * 0.62} strokeWidth={2.4} /> : null}
      {status === 'skipped' ? <Icon name="skip" color={p.muted} size={size * 0.55} /> : null}
    </View>
  );
}

export function QuestMeta({ dimension, minutes, effort, xp }: { dimension: Dimension; minutes: number; effort: Effort; xp?: number }) {
  const { t, palette: p } = useApp();
  const c = useDimColor(dimension);
  return (
    <Row wrap gap={SPACE.sm}>
      <View style={[styles.meta, { borderColor: c }]}>
        <DimensionGlyph dimension={dimension} color={c} size={14} />
        <Txt variant="caption" weight="600" color={c}>
          {t(`dim.${dimension}` as StringKey)}
        </Txt>
      </View>
      <Pill label={t('common.minutes', { n: minutes })} icon="clock" />
      <Pill label={t(`effort.${effort}` as StringKey)} />
      {xp !== undefined ? <Pill label={`+${xp} XP`} color={p.accent} /> : null}
    </Row>
  );
}

export function QuestPreviewRow({ title, criterion, dimension, minutes, effort, optional }: { title: string; criterion: string; dimension: Dimension; minutes: number; effort: Effort; optional?: boolean }) {
  const { t } = useApp();
  return (
    <Card style={{ gap: SPACE.sm }}>
      {optional ? <Txt variant="caption" muted>{t('common.optional')}</Txt> : null}
      <Txt variant="lead">{title}</Txt>
      <Txt variant="small" muted>{criterion}</Txt>
      <QuestMeta dimension={dimension} minutes={minutes} effort={effort} />
    </Card>
  );
}

/** The single dominant card on Today. */
export function PrimaryQuestCard({ quest }: { quest: QuestCard }) {
  const { t, locale, palette: p } = useApp();
  const complete = useCompleteQuest();
  return (
    <Card style={{ gap: SPACE.md, borderColor: p.accent, borderWidth: 1 }}>
      <Pressable onPress={() => router.push(`/quest/${quest.id}`)} accessibilityRole="button" accessibilityLabel={`${pick(quest.title, locale)}. ${pick(quest.criterion, locale)}`} style={{ gap: SPACE.sm }}>
        <Row>
          <Txt variant="caption" color={p.accent} weight="700" style={{ flex: 1 }}>
            {quest.kind === 'milestone' ? t('quest.milestone') : t('today.nextAction')}
          </Txt>
          <Icon name="chevron" color={p.muted} size={18} />
        </Row>
        <Txt variant="title" style={{ fontSize: 24, lineHeight: 30 }}>
          {pick(quest.title, locale)}
        </Txt>
        <Txt muted>{pick(quest.criterion, locale)}</Txt>
        {quest.adapted ? <Pill label={t('quest.adapted')} color={p.warning} /> : null}
        <QuestMeta dimension={quest.dimension} minutes={quest.minutes} effort={quest.effort} xp={quest.xp} />
      </Pressable>
      <Button label={t('quest.complete')} icon="check" onPress={async () => void (await complete(quest.id))} />
      <Row gap={SPACE.sm}>
        <Button label={t('quest.startFocus')} kind="secondary" icon="clock" compact style={{ flex: 1 }} onPress={() => router.push({ pathname: '/focus', params: { questId: quest.id } })} />
        <Button label={t('common.details')} kind="ghost" compact style={{ flex: 1 }} onPress={() => router.push(`/quest/${quest.id}`)} />
      </Row>
    </Card>
  );
}

/** Compact row: tap opens detail; the circle logs completion directly (accessible). */
export function QuestRow({ quest, showDate, dateLabel }: { quest: QuestCard; showDate?: boolean; dateLabel?: string }) {
  const { t, locale, palette: p } = useApp();
  const complete = useCompleteQuest();
  const pending = quest.status === 'pending';
  const statusLabel = t(`quest.status.${quest.status}` as StringKey);
  return (
    <View style={[styles.row, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Pressable
        onPress={pending ? () => void complete(quest.id) : undefined}
        disabled={!pending}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: quest.status === 'completed', disabled: !pending }}
        accessibilityLabel={pending ? `${t('quest.complete')}: ${pick(quest.title, locale)}` : `${pick(quest.title, locale)}: ${statusLabel}`}
        style={styles.check}
      >
        <StatusMark status={quest.status} />
      </Pressable>
      <Pressable onPress={() => router.push(`/quest/${quest.id}`)} accessibilityRole="button" accessibilityLabel={`${pick(quest.title, locale)}, ${statusLabel}`} style={{ flex: 1, paddingVertical: SPACE.md, paddingRight: SPACE.md, gap: 4 }}>
        {showDate && dateLabel ? <Txt variant="caption" muted>{dateLabel}</Txt> : null}
        <Txt weight="600" style={{ textDecorationLine: quest.status === 'completed' ? 'line-through' : 'none', opacity: pending ? 1 : 0.75 }}>
          {pick(quest.title, locale)}
        </Txt>
        <Row gap={SPACE.sm} wrap>
          <Txt variant="caption" muted>{t('common.minutes', { n: quest.minutes })}</Txt>
          <Txt variant="caption" muted>· {t(`dim.${quest.dimension}` as StringKey)}</Txt>
          {!pending ? <Txt variant="caption" muted>· {statusLabel}</Txt> : null}
          {quest.adapted ? <Txt variant="caption" color={p.warning}>· {t('quest.minimal')}</Txt> : null}
          {quest.kind === 'milestone' ? <Txt variant="caption" color={p.accent}>· {t('today.milestone')}</Txt> : null}
        </Row>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACE.sm, paddingVertical: 3, borderRadius: RADIUS.pill, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.md, borderWidth: StyleSheet.hairlineWidth, marginBottom: SPACE.sm },
  check: { width: MIN_TOUCH + 8, minHeight: MIN_TOUCH + 8, alignItems: 'center', justifyContent: 'center' },
});
