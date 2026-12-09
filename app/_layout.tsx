import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/ui/AppProvider';
import { CelebrationHost, ConfirmHost, Txt, WEB_MAX_WIDTH } from '@/ui/components';
import { SPACE } from '@/ui/theme';

function Root() {
  const { status, error, palette, scheme, reducedMotion, t } = useApp();
  return (
    <View style={{ flex: 1, backgroundColor: palette.heroB }}>
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? WEB_MAX_WIDTH : undefined, alignSelf: 'center', overflow: 'hidden' }}>
    <CelebrationHost>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.canvas },
          animation: reducedMotion ? 'none' : 'default',
        }}
      />
      <ConfirmHost />
      {status !== 'ready' ? (
        <View
          style={{ position: 'absolute', inset: 0, backgroundColor: palette.canvas, alignItems: 'center', justifyContent: 'center', padding: SPACE.xl, gap: SPACE.lg }}
          accessibilityLiveRegion="polite"
        >
          <Txt variant="display" accessibilityRole="header">
            {t('app.name')}
          </Txt>
          {status === 'loading' ? (
            <ActivityIndicator color={palette.accent} accessibilityLabel={t('common.loading')} />
          ) : (
            <Txt color={palette.danger} center>
              {`${t('error.generic')}\n${error ?? ''}`}
            </Txt>
          )}
        </View>
      ) : null}
    </CelebrationHost>
    </View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </SafeAreaProvider>
  );
}
