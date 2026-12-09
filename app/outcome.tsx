import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { createMetric, deleteMetric, deleteObservation, listMetrics, logObservation, type MetricView } from '@/application/outcomes';
import { parseNumericInput, validateMetricDefinition, type MetricDirection, type OutcomeError } from '@/domain/outcomes';
import { formatLocalDate, formatNumber, type StringKey } from '@/i18n';
import { useApp } from '@/ui/AppProvider';
import { BarChart, Icon } from '@/ui/art';
import { Button, Card, confirm, ErrorNote, Field, LoadingBlock, Row, Screen, Section, Segmented, ToggleRow, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

function MetricCard({ m, onChanged }: { m: MetricView; onChanged: () => void }) {
  const { t, locale, palette: p, run } = useApp();
  const { width } = useWindowDimensions();
  const [value, setValue] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const c = m.comparison;
  const add = async () => {
    const n = parseNumericInput(value);
    if (n === null) return setErr(t('outcome.err.not_finite'));
    if (m.metric.non_negative === 1 && n < 0) return setErr(t('outcome.err.negative_not_allowed'));
    const r = await run((ctx) => logObservation(ctx, m.metric.id, { value: n }));
    if (!r.ok) return setErr(t(`error.${r.error}` as StringKey));
    setValue('');
    setErr(null);
    onChanged();
  };
  return (
    <Card style={{ marginBottom: SPACE.md, gap: SPACE.sm }}>
      <Row>
        <Txt variant="lead" style={{ flex: 1 }}>{m.metric.label}</Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('common.delete')} ${m.metric.label}`}
          hitSlop={10}
          style={{ padding: SPACE.sm }}
          onPress={async () => {
            if (await confirm(m.metric.label, t('outcome.deleteMetric'), t('common.delete'), t('common.cancel'), true)) {
              await run((ctx) => deleteMetric(ctx, m.metric.id));
              onChanged();
            }
          }}
        >
          <Icon name="trash" color={p.muted} size={20} />
        </Pressable>
      </Row>
      <Txt variant="small" muted>{m.metric.unit} · {t('outcome.direction')} {t(`outcome.direction.${m.metric.direction}` as StringKey).toLowerCase()}</Txt>
      {c ? (
        <>
          <Txt>{t('outcome.latest', { value: formatNumber(locale, c.latest.value), unit: c.unit, date: formatLocalDate(locale, c.latest.localDate) })}</Txt>
          {c.baseline && c.delta !== null ? (
            <Txt variant="small" color={c.trend === 'improved' ? p.success : c.trend === 'declined' ? p.warning : p.muted}>
              {t('outcome.delta', { base: t(`outcome.base.${c.baseline.source}` as StringKey), delta: `${c.delta > 0 ? '+' : ''}${formatNumber(locale, c.delta)}`, unit: c.unit })}
              {c.trend !== 'n/a' && t(`outcome.trend.${c.trend}` as StringKey) ? ` · ${t(`outcome.trend.${c.trend}` as StringKey)}` : ''}
            </Txt>
          ) : null}
          {c.comparable.length > 1 ? (
            <BarChart values={c.comparable.slice(-14).map((o) => Math.max(0, o.value))} width={width - SPACE.lg * 4} height={56} color={p.accent} track={p.elevated} />
          ) : null}
          {c.excludedOtherUnits > 0 ? <Txt variant="caption" muted>{t('outcome.otherUnits', { n: c.excludedOtherUnits })}</Txt> : null}
        </>
      ) : null}
      <Row gap={SPACE.sm} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label={t('outcome.value', { unit: m.metric.unit })} value={value} onChangeText={setValue} keyboardType="decimal-pad" error={err} />
        </View>
        <Button label={t('outcome.add')} compact onPress={add} style={{ marginBottom: SPACE.md }} />
      </Row>
      {m.observations.slice(-5).reverse().map((o) => (
        <Row key={o.id} gap={SPACE.sm}>
          <Txt variant="small" muted style={{ width: 70 }}>{formatLocalDate(locale, o.local_date)}</Txt>
          <Txt variant="small" style={{ flex: 1 }}>{formatNumber(locale, o.value)} {o.unit}</Txt>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('common.delete')} ${formatNumber(locale, o.value)} ${o.unit}`}
            hitSlop={10}
            style={{ padding: SPACE.sm }}
            onPress={async () => {
              await run((ctx) => deleteObservation(ctx, o.id));
              onChanged();
            }}
          >
            <Icon name="close" color={p.muted} size={16} />
          </Pressable>
        </Row>
      ))}
    </Card>
  );
}

export default function Outcome() {
  const { t, run } = useApp();
  const { data, reload } = useQuery(listMetrics);
  const [label, setLabel] = useState('');
  const [unit, setUnit] = useState('');
  const [direction, setDirection] = useState<MetricDirection>('higher');
  const [nonNegative, setNonNegative] = useState(true);
  const [baseline, setBaseline] = useState('');
  const [err, setErr] = useState<OutcomeError | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const create = async () => {
    const b = baseline.trim() ? parseNumericInput(baseline) : null;
    if (baseline.trim() && b === null) return setErr('not_finite');
    const input = { label, unit, direction, nonNegative, baseline: b };
    const v = validateMetricDefinition(input);
    if (v) return setErr(v);
    setErr(null);
    const r = await run((ctx) => createMetric(ctx, input));
    if (!r.ok) return setSaveErr(r.error);
    setLabel('');
    setUnit('');
    setBaseline('');
    await reload();
  };

  return (
    <Screen back title={t('outcome.title')}>
      <Txt muted>{t('outcome.body')}</Txt>
      <View style={{ marginTop: SPACE.lg }}>
        {!data ? <LoadingBlock /> : data.length === 0 ? <Txt variant="small" muted>{t('outcome.empty')}</Txt> : data.map((m) => <MetricCard key={m.metric.id} m={m} onChanged={() => void reload()} />)}
      </View>
      <Section title={t('outcome.new')}>
        <Card>
          <Field label={t('outcome.label')} value={label} onChangeText={setLabel} maxLength={60} error={err === 'label_required' || err === 'too_long' ? t(`outcome.err.${err}`) : null} />
          <Field label={t('outcome.unit')} value={unit} onChangeText={setUnit} maxLength={20} error={err === 'unit_required' ? t('outcome.err.unit_required') : null} />
          <Txt variant="small" muted style={{ marginBottom: 6 }}>{t('outcome.direction')}</Txt>
          <Segmented<MetricDirection>
            label={t('outcome.direction')}
            value={direction}
            onChange={setDirection}
            options={[{ value: 'higher', label: t('outcome.direction.higher') }, { value: 'lower', label: t('outcome.direction.lower') }, { value: 'neutral', label: t('outcome.direction.neutral') }]}
          />
          <ToggleRow label={t('outcome.nonNegative')} value={nonNegative} onChange={setNonNegative} />
          <Field label={t('outcome.baseline')} value={baseline} onChangeText={setBaseline} keyboardType="numbers-and-punctuation" error={err === 'not_finite' || err === 'negative_not_allowed' ? t(`outcome.err.${err}`) : null} />
          <Button label={t('outcome.create')} icon="plus" onPress={create} />
          <ErrorNote code={saveErr} />
        </Card>
      </Section>
    </Screen>
  );
}
