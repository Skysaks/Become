import { Tabs } from 'expo-router/js-tabs';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/ui/AppProvider';
import { Icon, type IconName } from '@/ui/art';

const TABS: { name: string; icon: IconName; label: 'tabs.today' | 'tabs.journey' | 'tabs.progress' | 'tabs.collection' | 'tabs.profile' }[] = [
  { name: 'today', icon: 'today', label: 'tabs.today' },
  { name: 'journey', icon: 'journey', label: 'tabs.journey' },
  { name: 'progress', icon: 'progress', label: 'tabs.progress' },
  { name: 'collection', icon: 'collection', label: 'tabs.collection' },
  { name: 'profile', icon: 'profile', label: 'tabs.profile' },
];

export default function TabsLayout() {
  const { palette: p, t } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.accent,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.surface, borderTopColor: p.border, height: 62 + insets.bottom, paddingBottom: insets.bottom },
        sceneStyle: { backgroundColor: p.canvas },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.label),
            tabBarAccessibilityLabel: t(tab.label),
            tabBarLabel: ({ color }) => (
              <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color: String(color), fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 2 }}>
                {t(tab.label)}
              </Text>
            ),
            tabBarIcon: ({ color }) => <Icon name={tab.icon} color={String(color)} size={24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
