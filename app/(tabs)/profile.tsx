import { useState } from 'react';
import { View } from 'react-native';
import { changeTimezone } from '@/application/campaigns';
import { updatePreferences, updateProfile } from '@/application/profile';
import { getSettings } from '@/application/queries';
import { exportProfile, importProfile } from '@/application/transfer';
import { TITLES } from '@/domain/titles';
import { DIMENSIONS, type Dimension, type Locale } from '@/domain/types';
import type { StringKey } from '@/i18n';
import { pickImportText, saveBackup, shareExport } from '@/integrations/files';
import { APP_VERSION, useApp } from '@/ui/AppProvider';
import { Button, Card, Chip, confirm, Divider, ErrorNote, Field, LoadingBlock, Row, Screen, Section, Segmented, ToggleRow, Txt } from '@/ui/components';
import { useQuery } from '@/ui/useQuery';
import { SPACE } from '@/ui/theme';

const BUDGETS = [10, 20, 40, 60];

function IdentityForm({ initialName, initialIdentity, initialGoals, onSave }: { initialName: string; initialIdentity: string; initialGoals: string[]; onSave: (name: string, identity: string, goals: string[]) => unknown }) {
  const { t } = useApp();
  const [name, setName] = useState(initialName);
  const [identity, setIdentity] = useState(initialIdentity);
  const [goals, setGoals] = useState<string[]>(initialGoals);
  return (
    <>
      <Field label={t('profile.name')} value={name} onChangeText={setName} maxLength={40} />
      <Field label={t('profile.identity')} value={identity} onChangeText={setIdentity} placeholder={t('profile.identityPlaceholder')} multiline maxLength={280} />
      <Txt variant="small" muted style={{ marginBottom: SPACE.sm }}>{t('profile.goals')}</Txt>
      {goals.map((g, i) => (
        <Field key={i} label={t('profile.goalPlaceholder', { n: i + 1 })} value={g} onChangeText={(v) => setGoals(goals.map((x, j) => (j === i ? v : x)))} maxLength={120} />
      ))}
      <Button label={t('common.save')} kind="secondary" onPress={() => onSave(name, identity, goals)} />
    </>
  );
}

export default function Profile() {
  const { t, palette: p, run, reloadSettings, eraseEverything, mode, exitDemo, deviceTimeZone, locale } = useApp();
  const { data: s, reload } = useQuery(getSettings);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!s) return <Screen title={t('profile.title')}><LoadingBlock /></Screen>;

  const act = async (fn: Parameters<typeof run>[0], after?: () => Promise<void> | void) => {
    setErr(null);
    setNotice(null);
    const r = await run(fn);
    if (!r.ok) setErr(r.error);
    else {
      await after?.();
      await reload();
    }
    return r.ok;
  };

  const setDims = (d: Dimension) => {
    const cur = s.dimensions;
    const next = cur.includes(d) ? cur.filter((x) => x !== d) : cur.length >= 3 ? cur : [...cur, d];
    if (next.length === 0) return;
    void act((c) => updatePreferences(c, { dimensions: next }));
  };

  return (
    <Screen title={t('profile.title')}>
      {mode === 'demo' ? (
        <Card accent={p.warning} style={{ gap: SPACE.sm }}>
          <Txt variant="small">{t('demo.banner')}</Txt>
          <Button label={t('demo.exit')} kind="secondary" onPress={exitDemo} />
        </Card>
      ) : null}

      <Section title={t('profile.identity')}>
        <IdentityForm
          key={s.profile.updated_at}
          initialName={s.profile.display_name ?? ''}
          initialIdentity={s.profile.identity_statement ?? ''}
          initialGoals={[0, 1, 2].map((i) => s.goals[i] ?? '')}
          onSave={(name, identity, goals) => act((c) => updateProfile(c, { displayName: name, identityStatement: identity, goals: goals.filter((g) => g.trim()) }), () => setNotice(t('common.done')))}
        />
        {notice ? <Txt variant="small" color={p.success} style={{ marginTop: SPACE.sm }}>{notice}</Txt> : null}
      </Section>

      <Section title={t('profile.titleLabel')}>
        <ToggleRow label={t('profile.titlesEnabled')} value={s.profile.titles_enabled === 1} onChange={(v) => void act((c) => updateProfile(c, { titlesEnabled: v }), reloadSettings)} />
        {s.profile.titles_enabled === 1 ? (
          <Row wrap gap={SPACE.sm}>
            <Chip label={t('profile.titleNone')} selected={!s.profile.title} onPress={() => void act((c) => updateProfile(c, { title: null }), reloadSettings)} />
            {TITLES.map((ti) => (
              <Chip key={ti} label={t(`title.${ti}` as StringKey)} selected={s.profile.title === ti} onPress={() => void act((c) => updateProfile(c, { title: ti }), reloadSettings)} />
            ))}
          </Row>
        ) : null}
      </Section>

      <Section title={t('profile.plan')}>
        <Txt variant="small" muted style={{ marginBottom: SPACE.md }}>{t('profile.planNote')}</Txt>
        <Txt variant="label" style={{ marginBottom: SPACE.sm }}>{t('profile.dimensions')}</Txt>
        <Row wrap gap={SPACE.sm}>
          {DIMENSIONS.map((d) => {
            const idx = s.dimensions.indexOf(d);
            return <Chip key={d} dimension={d} label={idx >= 0 ? `${idx + 1}. ${t(`dim.${d}` as StringKey)}` : t(`dim.${d}` as StringKey)} selected={idx >= 0} onPress={() => setDims(d)} />;
          })}
        </Row>
        <Txt variant="label" style={{ marginTop: SPACE.lg, marginBottom: SPACE.sm }}>{t('profile.weekdays')}</Txt>
        <Row wrap gap={SPACE.sm}>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <Chip
              key={d}
              label={t(`weekday.${d}` as StringKey)}
              selected={s.weekdays.includes(d)}
              onPress={() => {
                const next = s.weekdays.includes(d) ? s.weekdays.filter((x) => x !== d) : [...s.weekdays, d];
                if (next.length) void act((c) => updatePreferences(c, { weekdays: next }));
              }}
            />
          ))}
        </Row>
        <Txt variant="label" style={{ marginTop: SPACE.lg, marginBottom: SPACE.sm }}>{t('profile.dailyTime')}: {t('common.minutes', { n: s.prefs.daily_minutes })}</Txt>
        <Row wrap gap={SPACE.sm}>
          {BUDGETS.map((b) => (
            <Chip key={b} label={t('common.minutes', { n: b })} selected={s.prefs.daily_minutes === b} onPress={() => void act((c) => updatePreferences(c, { dailyMinutes: b }))} />
          ))}
        </Row>
        <Txt variant="label" style={{ marginTop: SPACE.lg, marginBottom: SPACE.sm }}>{t('profile.coreCount')}</Txt>
        <Segmented
          label={t('profile.coreCount')}
          value={String(s.prefs.core_count)}
          onChange={(v) => void act((c) => updatePreferences(c, { coreCount: Number(v) }))}
          options={[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }]}
        />
      </Section>

      <Section title={t('profile.appearance')}>
        <Txt variant="label" style={{ marginBottom: SPACE.sm }}>{t('profile.theme')}</Txt>
        <Segmented
          label={t('profile.theme')}
          value={s.profile.theme}
          onChange={(v) => void act((c) => updateProfile(c, { theme: v }), reloadSettings)}
          options={[{ value: 'system', label: t('profile.theme.system') }, { value: 'light', label: t('profile.theme.light') }, { value: 'dark', label: t('profile.theme.dark') }]}
        />
        <Txt variant="label" style={{ marginTop: SPACE.lg, marginBottom: SPACE.sm }}>{t('profile.language')}</Txt>
        <Segmented<Locale>
          label={t('profile.language')}
          value={s.profile.locale}
          onChange={(v) => void act((c) => updateProfile(c, { locale: v }), reloadSettings)}
          options={[{ value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }]}
        />
        <View style={{ marginTop: SPACE.md }}>
          <ToggleRow label={t('profile.reducedMotion')} note={t('profile.reducedMotionNote')} value={s.prefs.reduced_motion === 1} onChange={(v) => void act((c) => updatePreferences(c, { reducedMotion: v }), reloadSettings)} />
        </View>
        <Divider />
        <Txt variant="label">{t('profile.timezone')}</Txt>
        <Txt variant="small" muted style={{ marginVertical: SPACE.sm }}>{t('profile.timezoneNote', { tz: s.profile.timezone })}</Txt>
        {deviceTimeZone !== s.profile.timezone ? (
          <Button label={t('profile.timezoneUseDevice', { tz: deviceTimeZone })} kind="secondary" compact onPress={() => void act((c) => changeTimezone(c, deviceTimeZone))} />
        ) : null}
      </Section>

      <Section title={t('profile.data')}>
        <Txt variant="small" muted style={{ marginBottom: SPACE.md }}>{t('profile.privacy')}</Txt>
        <View style={{ gap: SPACE.sm }}>
          <Button
            label={t('profile.export')}
            kind="secondary"
            icon="share"
            onPress={async () => {
              if (!(await confirm(t('profile.export'), t('profile.exportWarn'), t('common.continue'), t('common.cancel')))) return;
              await act(async (c) => {
                const json = await exportProfile(c, APP_VERSION);
                const r = await shareExport(json);
                if (r === 'unavailable') setErr('share_unavailable');
                if (r === 'copied') setNotice(t('profile.exportCopied'));
              });
            }}
          />
          <Button
            label={t('profile.import')}
            kind="secondary"
            onPress={async () => {
              const text = await pickImportText().catch(() => null);
              if (!text) return;
              if (!(await confirm(t('profile.import'), t('profile.importReplace'), t('common.confirm'), t('common.cancel'), true))) return;
              await act((c) => importProfile(c, text, { replace: true, appVersion: APP_VERSION, backup: saveBackup }), async () => {
                await reloadSettings();
                setNotice(t('profile.importDone'));
              });
            }}
          />
          <Button
            label={t('profile.reset')}
            kind="danger"
            icon="trash"
            onPress={async () => {
              if (!(await confirm(t('profile.reset'), t('profile.resetConfirm'), t('common.delete'), t('common.cancel'), true))) return;
              await eraseEverything();
            }}
          />
        </View>
        {notice ? <Txt variant="small" color={p.success} style={{ marginTop: SPACE.sm }}>{notice}</Txt> : null}
        <ErrorNote code={err} />
      </Section>

      <Section title={t('profile.about')}>
        <Txt variant="small" muted>{t('profile.version', { v: APP_VERSION })} · {locale.toUpperCase()}</Txt>
        <Txt variant="small" muted style={{ marginTop: SPACE.sm }}>{t('profile.disclaimer')}</Txt>
        <Txt variant="small" muted style={{ marginTop: SPACE.sm }}>{t('profile.notifications')}</Txt>
      </Section>
    </Screen>
  );
}
