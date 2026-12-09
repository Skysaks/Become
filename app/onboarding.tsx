import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { createProfile, previewFirstDay } from '@/application/profile';
import { getCatalog } from '@/content/catalog';
import { rankCampaignsForDimensions } from '@/domain/catalog';
import { addDays, localDateOf } from '@/domain/dates';
import { DIMENSIONS, type Dimension, type Intensity, type Locale } from '@/domain/types';
import { pick, type StringKey } from '@/i18n';
import { selectionHaptic } from '@/integrations/haptics';
import { useApp } from '@/ui/AppProvider';
import { Icon } from '@/ui/art';
import { Button, Card, Chip, ErrorNote, Field, Pill, ProgressBar, Row, Screen, Segmented, Txt } from '@/ui/components';
import { QuestPreviewRow } from '@/features/QuestViews';
import { SPACE } from '@/ui/theme';

const BUDGETS = [10, 20, 40, 60];
const STEPS = 6;

export default function Onboarding() {
  const { t, locale, setDraftLocale, run, reloadSettings, deviceTimeZone, palette: p } = useApp();
  const catalog = getCatalog();
  const [step, setStep] = useState(0);
  const [dims, setDims] = useState<Dimension[]>([]);
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [budget, setBudget] = useState(20);
  const [custom, setCustom] = useState('');
  const [intensity, setIntensity] = useState<Intensity>('steady');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [startToday, setStartToday] = useState(true);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const ranked = useMemo(() => rankCampaignsForDimensions(catalog.campaignList, dims), [catalog, dims]);
  const chosen = campaignId ?? ranked[0]?.id ?? 'reset';
  const customMinutes = Number.parseInt(custom, 10);
  const minutes = custom ? (Number.isFinite(customMinutes) ? Math.min(120, Math.max(5, customMinutes)) : budget) : budget;
  const [openedAt] = useState(() => Date.now());
  const today = localDateOf(openedAt, deviceTimeZone);
  const firstDate = startToday ? today : addDays(today, 1);
  const preview = useMemo(
    () => previewFirstDay(catalog, { dimensions: dims, dailyMinutes: minutes, intensity, campaignTemplateId: chosen }, firstDate),
    [catalog, dims, minutes, intensity, chosen, firstDate],
  );

  const toggleDim = (d: Dimension) => {
    selectionHaptic();
    setDims((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : cur.length >= 3 ? cur : [...cur, d]));
    setCampaignId(null);
  };
  const canNext = step === 1 ? dims.length >= 1 : step === 2 ? weekdays.length >= 1 : true;

  const finish = async () => {
    setErr(null);
    const r = await run((ctx) =>
      createProfile(ctx, {
        locale,
        timezone: deviceTimeZone,
        displayName: name || null,
        dimensions: dims,
        weekdays,
        dailyMinutes: minutes,
        intensity,
        confidence,
        campaignTemplateId: chosen,
        startToday,
      }),
    );
    if (!r.ok) return setErr(r.error);
    await reloadSettings();
    router.replace('/today');
  };

  return (
    <Screen back={step === 0} header={
      <View style={{ paddingHorizontal: SPACE.lg, paddingTop: SPACE.md, gap: SPACE.sm }}>
        <Txt variant="caption" muted>{t('onb.step', { n: step + 1, total: STEPS })}</Txt>
        <ProgressBar ratio={(step + 1) / STEPS} label={t('onb.step', { n: step + 1, total: STEPS })} height={4} />
      </View>
    }>
      <View style={{ gap: SPACE.lg, marginTop: SPACE.lg }}>
        {step === 0 && (
          <>
            <Txt variant="title">{t('onb.language.title')}</Txt>
            {(['en', 'fr'] as Locale[]).map((l) => (
              <Chip key={l} label={l === 'en' ? 'English' : 'Français'} selected={locale === l} onPress={() => setDraftLocale(l)} />
            ))}
          </>
        )}
        {step === 1 && (
          <>
            <Txt variant="title">{t('onb.dims.title')}</Txt>
            <Txt muted>{t('onb.dims.body')}</Txt>
            <Row wrap gap={SPACE.sm}>
              {DIMENSIONS.map((d) => {
                const idx = dims.indexOf(d);
                return (
                  <Chip
                    key={d}
                    dimension={d}
                    label={idx >= 0 ? `${idx + 1}. ${t(`dim.${d}` as StringKey)}` : t(`dim.${d}` as StringKey)}
                    selected={idx >= 0}
                    onPress={() => toggleDim(d)}
                  />
                );
              })}
            </Row>
            <Txt variant="small" muted>{t('onb.dims.count', { n: dims.length })}</Txt>
          </>
        )}
        {step === 2 && (
          <>
            <Txt variant="title">{t('onb.schedule.title')}</Txt>
            <Txt muted>{t('onb.schedule.body')}</Txt>
            <Row wrap gap={SPACE.sm}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <Chip
                  key={d}
                  label={t(`weekday.${d}` as StringKey)}
                  selected={weekdays.includes(d)}
                  onPress={() => setWeekdays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))}
                />
              ))}
            </Row>
          </>
        )}
        {step === 3 && (
          <>
            <Txt variant="title">{t('onb.time.title')}</Txt>
            <Txt muted>{t('onb.time.body')}</Txt>
            <Row wrap gap={SPACE.sm}>
              {BUDGETS.map((b) => (
                <Chip key={b} label={t('common.minutes', { n: b })} selected={!custom && budget === b} onPress={() => { setBudget(b); setCustom(''); }} />
              ))}
            </Row>
            <Field label={t('onb.time.customLabel')} value={custom} onChangeText={(s) => setCustom(s.replace(/[^0-9]/g, '').slice(0, 3))} keyboardType="numeric" />
            <Txt variant="lead">{t('onb.intensity.title')}</Txt>
            {(['gentle', 'steady', 'ambitious'] as Intensity[]).map((i) => (
              <Chip key={i} label={t(`onb.intensity.${i}` as StringKey)} selected={intensity === i} onPress={() => setIntensity(i)} />
            ))}
            <Txt variant="lead" style={{ marginTop: SPACE.md }}>{t('onb.confidence.title')}</Txt>
            <Txt variant="small" muted>{t('onb.confidence.body')}</Txt>
            <Row wrap gap={SPACE.sm}>
              {[1, 2, 3, 4, 5].map((c) => (
                <Chip key={c} label={String(c)} selected={confidence === c} onPress={() => setConfidence(confidence === c ? null : c)} />
              ))}
              <Chip label={t('onb.confidence.skip')} selected={confidence === null} onPress={() => setConfidence(null)} />
            </Row>
          </>
        )}
        {step === 4 && (
          <>
            <Txt variant="title">{t('onb.campaign.title')}</Txt>
            <Txt muted>{t('onb.campaign.body')}</Txt>
            {ranked.map((c, i) => (
              <Card key={c.id} onPress={() => setCampaignId(c.id)} accent={chosen === c.id ? p.accent : undefined} accessibilityLabel={`${pick(c.title, locale)}, ${t('onb.campaign.days', { n: c.duration_days })}`}>
                <Row>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Row gap={SPACE.sm}>
                      <Txt variant="lead">{pick(c.title, locale)}</Txt>
                      {i === 0 ? <Pill label={t('onb.campaign.suggested')} color={p.accent} /> : null}
                    </Row>
                    <Txt variant="small" muted>{t('onb.campaign.days', { n: c.duration_days })} · {c.dimensions.map((d) => t(`dim.${d}` as StringKey)).join(' · ')}</Txt>
                  </View>
                  {chosen === c.id ? <Icon name="check" color={p.accent} /> : null}
                </Row>
              </Card>
            ))}
          </>
        )}
        {step === 5 && (
          <>
            <Txt variant="title">{t('onb.preview.title')}</Txt>
            <Segmented
              label={t('onb.preview.title')}
              value={startToday ? 'today' : 'tomorrow'}
              onChange={(v) => setStartToday(v === 'today')}
              options={[{ value: 'today', label: t('onb.preview.startToday') }, { value: 'tomorrow', label: t('onb.preview.startTomorrow') }]}
            />
            {/* Adjust the plan in place: no need to go back two steps. */}
            <Row wrap gap={SPACE.sm}>
              {BUDGETS.map((b) => (
                <Chip key={b} label={t('common.minutes', { n: b })} selected={!custom && budget === b} onPress={() => { setBudget(b); setCustom(''); }} />
              ))}
            </Row>
            <Segmented<Intensity>
              label={t('onb.intensity.title')}
              value={intensity}
              onChange={setIntensity}
              options={(['gentle', 'steady', 'ambitious'] as Intensity[]).map((i) => ({ value: i, label: t(`onb.intensity.${i}` as StringKey).split(' · ')[0]! }))}
            />
            {preview?.core.map((q) => <QuestPreviewRow key={q.templateId} title={pick(q.title, locale)} criterion={pick(q.criterion, locale)} dimension={q.dimension} minutes={q.minutes} effort={q.effort} />)}
            {preview ? <Txt variant="small" muted>{t('onb.preview.coreTotal', { n: preview.coreMinutes, budget: minutes })}</Txt> : null}
            {preview?.optional.length ? <Txt variant="label" muted>{t('today.optional')}</Txt> : null}
            {preview?.optional.map((q) => <QuestPreviewRow key={q.templateId} title={pick(q.title, locale)} criterion={pick(q.criterion, locale)} dimension={q.dimension} minutes={q.minutes} effort={q.effort} optional />)}
            
            <Field label={t('onb.name.label')} value={name} onChangeText={setName} maxLength={40} />
            <Card>
              <Row gap={SPACE.md}>
                <Icon name="moon" color={p.success} />
                <View style={{ flex: 1 }}>
                  <Txt weight="700">{t('onb.privacy.title')}</Txt>
                  <Txt variant="small" muted>{t('onb.privacy.body')}</Txt>
                </View>
              </Row>
            </Card>
            <ErrorNote code={err} />
          </>
        )}
        <Row gap={SPACE.md} style={{ marginTop: SPACE.md }}>
          {step > 0 ? <Button label={t('common.back')} kind="ghost" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          {step < STEPS - 1 ? (
            <Button label={t('common.continue')} onPress={() => setStep(step + 1)} disabled={!canNext} style={{ flex: 2 }} />
          ) : (
            <Button label={t('onb.finish')} icon="arrow" onPress={finish} style={{ flex: 2 }} />
          )}
        </Row>
      </View>
    </Screen>
  );
}
