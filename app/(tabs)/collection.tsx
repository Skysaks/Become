import { useState } from 'react';
import { Platform, Pressable, Share, useWindowDimensions, View } from 'react-native';
import { getCollection } from '@/application/queries';
import type { AchievementView } from '@/application/achievements';
import { getCatalog } from '@/content/catalog';
import { localDateOf } from '@/domain/dates';
import { formatLocalDate, pick, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { DIM_OR_BRASS, Emblem } from '@/ui/art';
import { Button, Card, LoadingBlock, Pill, ProgressBar, Row, Screen, Section, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { DIMENSION_COLORS, RADIUS, SPACE } from '@/ui/theme';



export default function Collection() {
  const { t, locale, palette: p, scheme, deviceTimeZone } = useApp();
  const isoToLocalDate = (iso: string) => localDateOf(Date.parse(iso), deviceTimeZone);
  const { width } = useWindowDimensions();
  const { data, loading } = useQuery(getCollection);
  const [selected, setSelected] = useState<AchievementView | null>(null);
  const cols = 3;
  const cell = (width - SPACE.lg * 2 - SPACE.sm * (cols - 1)) / cols;
  if (loading || !data) return <Screen title={t('collection.title')}><LoadingBlock /></Screen>;

  const tintOf = (a: AchievementView) => DIM_OR_BRASS(a.tint, DIMENSION_COLORS[scheme], p.accent);
  const share = async (a: AchievementView) => {
    const message = t('collection.shareText', { name: t(`ach.${a.id}` as StringKey), date: a.firstEarnedAt ? formatLocalDate(locale, isoToLocalDate(a.firstEarnedAt)) : '' });
    if (Platform.OS === 'web') return;
    await Share.share({ message });
  };

  return (
    <Screen title={t('collection.title')}>
      <Txt variant="small" muted>{t('collection.body')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm, marginTop: SPACE.lg }}>
        {data.achievements.map((a) => {
          const name = t(`ach.${a.id}` as StringKey);
          const state = a.status === 'earned' ? t('collection.earned', { date: a.firstEarnedAt ? formatLocalDate(locale, isoToLocalDate(a.firstEarnedAt)) : '' }) : a.status === 'revoked' ? t('collection.revoked') : t('collection.locked');
          return (
            <Pressable
              key={a.id}
              onPress={() => setSelected(selected?.id === a.id ? null : a)}
              accessibilityRole="button"
              accessibilityLabel={`${name}. ${state}. ${t(`ach.${a.id}.desc` as StringKey)}`}
              accessibilityState={{ selected: selected?.id === a.id }}
              style={{ width: cell, alignItems: 'center', paddingVertical: SPACE.md, borderRadius: RADIUS.md, backgroundColor: selected?.id === a.id ? p.elevated : p.surface, borderWidth: 1, borderColor: selected?.id === a.id ? tintOf(a) : p.border, gap: 6 }}
            >
              <Emblem motif={a.motif} tint={tintOf(a)} state={a.status} surface={p.surface} muted={p.muted} size={Math.min(72, cell - 24)} />
              <Txt variant="caption" weight="600" center numberOfLines={2} color={a.status === 'earned' ? p.text : p.muted}>{name}</Txt>
            </Pressable>
          );
        })}
      </View>

      {selected ? (
        <Card style={{ marginTop: SPACE.lg, gap: SPACE.sm }} accent={tintOf(selected)}>
          <Txt variant="lead">{t(`ach.${selected.id}` as StringKey)}</Txt>
          <Txt muted>{t(`ach.${selected.id}.desc` as StringKey)}</Txt>
          {selected.status === 'earned' && selected.firstEarnedAt ? (
            <Pill label={t('collection.earned', { date: formatLocalDate(locale, isoToLocalDate(selected.firstEarnedAt)) })} color={p.success} />
          ) : selected.status === 'revoked' ? (
            <Txt variant="small" color={p.warning}>{t('collection.revoked')}</Txt>
          ) : null}
          {selected.status !== 'earned' ? (
            <>
              <ProgressBar ratio={selected.progressRatio} label={t('collection.progress', { value: selected.progressValue, threshold: selected.threshold })} />
              <Txt variant="caption" muted>{t('collection.progress', { value: Math.min(selected.progressValue, selected.threshold), threshold: selected.threshold })}</Txt>
            </>
          ) : Platform.OS !== 'web' ? (
            <Button label={t('collection.share')} kind="secondary" icon="share" compact onPress={() => share(selected)} />
          ) : null}
        </Card>
      ) : null}

      <Section title={t('collection.archive')}>
        {data.archives.length === 0 ? <Txt variant="small" muted>{t('collection.archiveEmpty')}</Txt> : null}
        {data.archives.map((a) => {
          const tpl = getCatalog().campaigns.get(a.templateId);
          return (
            <Card key={a.id} style={{ marginBottom: SPACE.sm, gap: 4 }}>
              <Row>
                <Txt weight="700" style={{ flex: 1 }}>{pick(tpl?.title, locale) || a.templateId}</Txt>
                <Pill label={t(`collection.status.${a.status}` as StringKey)} color={a.status === 'completed' ? p.success : p.muted} />
              </Row>
              {a.archive ? (
                <>
                  <Txt variant="small" muted>{formatLocalDate(locale, a.archive.startDate)} – {formatLocalDate(locale, a.archive.endDate)}</Txt>
                  <Txt variant="small">{t('collection.archiveLine', { full: a.archive.coreFull, due: a.archive.coreDue, xp: a.archive.xpEarned, m: a.archive.milestonesCompleted, mo: a.archive.milestonesOffered })}</Txt>
                </>
              ) : null}
            </Card>
          );
        })}
      </Section>
    </Screen>
  );
}
