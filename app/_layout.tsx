import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/ui/AppProvider';
import { CelebrationHost, Txt } from '@/ui/components';
import { SPACE } from '@/ui/theme';

function Root() {
  const { status, error, palette, scheme, reducedMotion, t } = useApp();
  return (
    <CelebrationHost>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.canvas },
          animation: reducedMotion ? 'none' : 'default',
        }}
      />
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
