import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Haptics are best-effort: unsupported platforms and failures are ignored silently. */
export function successHaptic(): void {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

export function selectionHaptic(): void {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}
