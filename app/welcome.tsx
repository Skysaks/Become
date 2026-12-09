import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { importProfile } from '@/application/transfer';
import { pickImportText } from '@/integrations/files';
import { APP_VERSION, useApp } from '@/ui/AppProvider';
import { HeroBackdrop, Icon } from '@/ui/art';
import { Button, ErrorNote, Row, Txt, useContentWidth } from '@/ui/components';
import { SPACE } from '@/ui/theme';

export default function Welcome() {
  const { palette: p, t, enterDemo, run, reloadSettings } = useApp();
  const width = useContentWidth();
  const { height } = useWindowDimensions();
  const [err, setErr] = useState<string | null>(null);

  const restore = async () => {
    setErr(null);
    const text = await pickImportText().catch(() => null);
    if (!text) return;
    const r = await run((ctx) => importProfile(ctx, text, { replace: false, appVersion: APP_VERSION }));
    if (!r.ok) return setErr(r.error);
    await reloadSettings();
    router.replace('/today');
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.canvas }}>
      <HeroBackdrop width={width} height={height} seed="welcome" from={p.heroA} to={p.heroB} line={p.text} glow={p.accent} />
      <SafeAreaView style={{ flex: 1, padding: SPACE.xl, justifyContent: 'space-between' }}>
        <View style={{ marginTop: SPACE.xxl }}>
          <Txt variant="label" color={p.accent} style={{ letterSpacing: 3 }}>
            {t('app.name')}
          </Txt>
          <Txt variant="title" style={{ marginTop: SPACE.lg, fontSize: 32, lineHeight: 38 }}>
            {t('welcome.title')}
          </Txt>
          <Txt muted style={{ marginTop: SPACE.lg }}>
            {t('welcome.body')}
          </Txt>
          <View style={{ marginTop: SPACE.xl, gap: SPACE.md }}>
            {(['welcome.point1', 'welcome.point2', 'welcome.point3'] as const).map((k) => (
              <Row key={k} gap={SPACE.md}>
                <Icon name="check" color={p.success} size={20} />
                <Txt style={{ flex: 1 }}>{t(k)}</Txt>
              </Row>
            ))}
          </View>
        </View>
        <View style={{ gap: SPACE.md }}>
          <ErrorNote code={err} />
          <Button label={t('welcome.start')} icon="arrow" onPress={() => router.push('/onboarding')} />
          <Button label={t('welcome.demo')} kind="secondary" onPress={enterDemo} accessibilityHint={t('welcome.demoNote')} />
          <Txt variant="caption" muted center>
            {t('welcome.demoNote')}
          </Txt>
          <Button label={t('welcome.restore')} kind="ghost" compact onPress={restore} />
          <Txt variant="caption" muted center>
            {t('profile.version', { v: APP_VERSION })}
          </Txt>
        </View>
      </SafeAreaView>
    </View>
  );
}
