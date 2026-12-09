import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Dimension } from '@/domain/types';
import type { StringKey } from '@/i18n';
import { useApp } from './AppProvider';
import { DimensionGlyph, Icon, type IconName } from './art';
import { DIMENSION_COLORS, MIN_TOUCH, RADIUS, SPACE, TYPE, type Palette } from './theme';

/** On wide web screens the app is shown as a phone-width column. */
export const WEB_MAX_WIDTH = 520;

export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' ? Math.min(width, WEB_MAX_WIDTH) : width;
}

export function usePalette(): Palette {
  return useApp().palette;
}

export function useDimColor(d: Dimension): string {
  const { scheme } = useApp();
  return DIMENSION_COLORS[scheme][d];
}

type TxtVariant = 'display' | 'title' | 'lead' | 'body' | 'small' | 'caption' | 'label';

export function Txt({
  children,
  variant = 'body',
  color,
  muted,
  weight,
  style,
  center,
  numberOfLines,
  accessibilityRole,
}: {
  children: ReactNode;
  variant?: TxtVariant;
  color?: string;
  muted?: boolean;
  weight?: TextStyle['fontWeight'];
  style?: StyleProp<TextStyle>;
  center?: boolean;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text';
}) {
  const p = usePalette();
  const variants: Record<TxtVariant, TextStyle> = {
    display: { fontSize: TYPE.display, lineHeight: 42, fontWeight: '700', letterSpacing: -0.6 },
    title: { fontSize: TYPE.title, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4 },
    lead: { fontSize: TYPE.lead, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2 },
    body: { fontSize: TYPE.body, lineHeight: 23 },
    small: { fontSize: TYPE.small, lineHeight: 20 },
    caption: { fontSize: TYPE.caption, lineHeight: 16 },
    label: { fontSize: TYPE.small, lineHeight: 18, fontWeight: '600', letterSpacing: 0.2 },
  };
  const base = variants[variant];
  return (
    <Text
      maxFontSizeMultiplier={variant === 'display' ? 1.6 : 2.2}
      numberOfLines={numberOfLines}
      accessibilityRole={accessibilityRole ?? (variant === 'title' || variant === 'display' ? 'header' : undefined)}
      style={[base, { color: color ?? (muted ? p.muted : p.text) }, weight ? { fontWeight: weight } : null, center ? { textAlign: 'center' } : null, style]}
    >
      {children}
    </Text>
  );
}

export function DemoBanner() {
  const { mode, t, exitDemo, palette } = useApp();
  if (mode !== 'demo') return null;
  return (
    <View style={[styles.demo, { backgroundColor: palette.warning }]} accessibilityRole="summary">
      <Txt variant="caption" color={palette.canvas} weight="700" style={{ flex: 1 }}>
        {t('demo.banner')}
      </Txt>
      <Pressable
        onPress={() => void exitDemo()}
        accessibilityRole="button"
        accessibilityLabel={t('demo.exit')}
        hitSlop={8}
        style={{ minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: SPACE.sm }}
      >
        <Txt variant="caption" color={palette.canvas} weight="700" style={{ textDecorationLine: 'underline' }}>
          {t('demo.exit')}
        </Txt>
      </Pressable>
    </View>
  );
}

/** Scrollable page with safe areas, optional header/back and the demo banner. */
export function Screen({
  children,
  title,
  back,
  scroll = true,
  padded = true,
  header,
  edges = ['top'],
}: {
  children: ReactNode;
  title?: string;
  back?: boolean;
  scroll?: boolean;
  padded?: boolean;
  header?: ReactNode;
  edges?: ('top' | 'bottom')[];
}) {
  const p = usePalette();
  const { t } = useApp();
  const content = (
    <>
      {header}
      {(title || back) && (
        <View style={[styles.navRow, { paddingHorizontal: padded ? SPACE.lg : 0 }]}>
          {back && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
              hitSlop={8}
              style={[styles.iconBtn, { backgroundColor: p.surface, borderColor: p.border }]}
            >
              <Icon name="back" color={p.text} />
            </Pressable>
          )}
          {title ? (
            <Txt variant="title" style={{ flex: 1 }}>
              {title}
            </Txt>
          ) : null}
        </View>
      )}
      <View style={padded ? { paddingHorizontal: SPACE.lg } : null}>{children}</View>
      <View style={{ height: SPACE.xxl * 2 }} />
    </>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: p.canvas }}>
      <DemoBanner />
      {scroll ? (
        <ScrollView contentContainerStyle={{ paddingBottom: SPACE.xl }} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{content}</View>
      )}
    </SafeAreaView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  busy,
  accessibilityHint,
  style,
  compact,
}: {
  label: string;
  onPress: () => unknown;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const p = usePalette();
  const [pending, setPending] = useState(false);
  const isBusy = busy || pending;
  const bg = { primary: p.accent, secondary: p.elevated, ghost: 'transparent', danger: 'transparent' }[kind];
  const fg = { primary: p.accentText, secondary: p.text, ghost: p.text, danger: p.danger }[kind];
  const border = kind === 'danger' ? p.danger : kind === 'ghost' ? p.border : 'transparent';
  const handle = async () => {
    if (isBusy || disabled) return;
    setPending(true);
    try {
      await onPress();
    } finally {
      setPending(false);
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, busy: isBusy }}
      disabled={disabled || isBusy}
      onPress={() => void handle()}
      style={({ pressed }) => [
        styles.button,
        compact && { paddingVertical: SPACE.sm, paddingHorizontal: SPACE.md },
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : pressed ? 0.82 : 1 },
        style,
      ]}
    >
      {isBusy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={20} /> : null}
      <Txt variant="label" color={fg} style={{ fontSize: compact ? 14 : 16 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function Card({ children, style, onPress, accessibilityLabel, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string; accent?: string }) {
  const p = usePalette();
  const inner = [styles.card, { backgroundColor: p.surface, borderColor: accent ?? p.border }, style];
  if (!onPress) return <View style={inner}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [inner, { opacity: pressed ? 0.88 : 1 }]}>
      {children}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  dimension,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  dimension?: Dimension;
  accessibilityLabel?: string;
}) {
  const p = usePalette();
  const dim = useDimColor(dimension ?? 'discipline');
  const content = (
    <>
      {dimension ? <DimensionGlyph dimension={dimension} color={selected ? p.accentText : dim} size={18} /> : null}
      {icon ? <Icon name={icon} size={16} color={selected ? p.accentText : p.muted} /> : null}
      <Txt variant="small" weight="600" color={selected ? p.accentText : p.text}>
        {label}
      </Txt>
    </>
  );
  const style = [styles.chip, { backgroundColor: selected ? p.accent : p.surface, borderColor: selected ? p.accent : p.border }];
  if (!onPress) return <View style={[style, { minHeight: 32, paddingVertical: 4 }]}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: !!selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [style, { opacity: pressed ? 0.8 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

export function Pill({ label, color, icon }: { label: string; color?: string; icon?: IconName }) {
  const p = usePalette();
  const c = color ?? p.muted;
  return (
    <View style={[styles.pill, { borderColor: c }]}>
      {icon ? <Icon name={icon} size={14} color={c} /> : null}
      <Txt variant="caption" weight="600" color={c}>
        {label}
      </Txt>
    </View>
  );
}

export function Section({ title, children, right, style }: { title: string; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: SPACE.xl }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: SPACE.md }}>
        <Txt variant="lead" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Txt>
        {right}
      </View>
      {children}
    </View>
  );
}

export function ProgressBar({ ratio, color, label, height = 8 }: { ratio: number; color?: string; label: string; height?: number }) {
  const p = usePalette();
  const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(r * 100) }}
      style={{ height, borderRadius: height, backgroundColor: p.elevated, overflow: 'hidden' }}
    >
      <View style={{ width: `${r * 100}%`, height, backgroundColor: color ?? p.accent, borderRadius: height }} />
    </View>
  );
}

export function Stat({ label, value, hint, color }: { label: string; value: string; hint?: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.stat, { backgroundColor: p.surface, borderColor: p.border }]} accessible accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`}>
      <Txt variant="caption" muted>
        {label}
      </Txt>
      <Txt variant="lead" color={color} style={{ fontVariant: ['tabular-nums'], fontSize: 22 }}>
        {value}
      </Txt>
      {hint ? (
        <Txt variant="caption" muted numberOfLines={3}>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

export function Row({ children, gap = SPACE.sm, wrap, style }: { children: ReactNode; gap?: number; wrap?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

export function Divider() {
  const p = usePalette();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.border, marginVertical: SPACE.md }} />;
}

export function ToggleRow({ label, value, onChange, note }: { label: string; value: boolean; onChange: (v: boolean) => void; note?: string }) {
  const p = usePalette();
  return (
    <View style={{ minHeight: MIN_TOUCH, paddingVertical: SPACE.sm }}>
      <Row>
        <Txt style={{ flex: 1 }}>{label}</Txt>
        <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: p.accent, false: p.elevated }} thumbColor={Platform.OS === 'android' ? p.text : undefined} />
      </Row>
      {note ? (
        <Txt variant="caption" muted style={{ marginTop: 4 }}>
          {note}
        </Txt>
      ) : null}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  maxLength,
  error,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'numbers-and-punctuation';
  multiline?: boolean;
  maxLength?: number;
  error?: string | null;
}) {
  const p = usePalette();
  return (
    <View style={{ marginBottom: SPACE.md }}>
      <Txt variant="small" muted style={{ marginBottom: 6 }}>
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={p.muted}
        keyboardType={keyboardType}
        multiline={multiline}
        maxLength={maxLength}
        maxFontSizeMultiplier={2}
        style={[
          styles.input,
          { color: p.text, backgroundColor: p.surface, borderColor: error ? p.danger : p.border },
          multiline && { minHeight: 88, textAlignVertical: 'top' },
        ]}
      />
      {error ? (
        <Txt variant="caption" color={p.danger} style={{ marginTop: 4 }} accessibilityRole="text">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const p = usePalette();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segment, { backgroundColor: p.elevated }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, on && { backgroundColor: p.surface }]}
          >
            <Txt variant="small" weight={on ? '700' : '500'} color={on ? p.text : p.muted} center numberOfLines={1}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border, alignItems: 'flex-start', gap: SPACE.sm }]}>
      <Txt variant="lead">{title}</Txt>
      {body ? <Txt muted>{body}</Txt> : null}
      {action}
    </View>
  );
}

export function LoadingBlock() {
  const p = usePalette();
  const { t } = useApp();
  return (
    <View style={{ padding: SPACE.xl, alignItems: 'center' }} accessibilityLabel={t('common.loading')}>
      <ActivityIndicator color={p.accent} />
    </View>
  );
}

export function ErrorNote({ code, message }: { code?: string | null; message?: string | null }) {
  const p = usePalette();
  const { t } = useApp();
  if (!code && !message) return null;
  const key = `error.${code}` as StringKey;
  const text = code && t(key) !== key ? t(key) : t('error.generic');
  return (
    <View accessibilityRole="alert" style={[styles.card, { borderColor: p.danger, backgroundColor: p.surface, marginTop: SPACE.md }]}>
      <Txt color={p.danger}>{text}</Txt>
    </View>
  );
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
  resolve: (ok: boolean) => void;
}

let pushConfirm: ((r: ConfirmRequest) => void) | null = null;

/** Native: system alert. Web (including sandboxed frames where window.confirm is refused): in-app dialog. */
export function confirm(title: string, message: string, confirmLabel: string, cancelLabel: string, destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (!pushConfirm) return Promise.resolve(false);
    const push = pushConfirm;
    return new Promise((resolve) => push({ title, message, confirmLabel, cancelLabel, destructive, resolve }));
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

export function ConfirmHost() {
  const p = usePalette();
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    pushConfirm = (r) => setReq(r);
    return () => {
      pushConfirm = null;
    };
  }, []);
  if (!req) return null;
  const close = (ok: boolean) => {
    req.resolve(ok);
    setReq(null);
  };
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: p.overlay, justifyContent: 'center', padding: SPACE.xl }]} accessibilityViewIsModal>
      <View accessibilityRole="alert" style={[styles.card, { backgroundColor: p.surface, borderColor: p.border, gap: SPACE.md, maxWidth: 440, width: '100%', alignSelf: 'center' }]}>
        <Txt variant="lead">{req.title}</Txt>
        <Txt muted>{req.message}</Txt>
        <Row gap={SPACE.sm} style={{ marginTop: SPACE.sm }}>
          <Button label={req.cancelLabel} kind="ghost" style={{ flex: 1 }} onPress={() => close(false)} />
          <Button label={req.confirmLabel} kind={req.destructive ? 'danger' : 'primary'} style={{ flex: 1 }} onPress={() => close(true)} />
        </Row>
      </View>
    </View>
  );
}

// ---- Celebration toast: 200–450 ms entrance; level-up 800 ms; reduced motion => static text ----

interface Celebration {
  title: string;
  subtitle?: string;
  levelUp?: boolean;
}

const CelebrateCtx = createContext<(c: Celebration) => void>(() => undefined);

export function CelebrationHost({ children }: { children: ReactNode }) {
  const { palette: p, reducedMotion } = useApp();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<Celebration | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const celebrate = useCallback(
    (c: Celebration) => {
      if (timer.current) clearTimeout(timer.current);
      setCurrent(c);
      AccessibilityInfo.announceForAccessibility(c.subtitle ? `${c.title}. ${c.subtitle}` : c.title);
      if (reducedMotion) anim.setValue(1);
      else {
        anim.setValue(0);
        Animated.timing(anim, { toValue: 1, duration: c.levelUp ? 800 : 320, useNativeDriver: Platform.OS !== 'web' }).start();
      }
      timer.current = setTimeout(() => setCurrent(null), c.levelUp ? 3200 : 2200);
    },
    [anim, reducedMotion],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <CelebrateCtx.Provider value={celebrate}>
      {children}
      {current ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.toast,
            {
              top: insets.top + SPACE.md,
              backgroundColor: current.levelUp ? p.accent : p.elevated,
              borderColor: current.levelUp ? p.accent : p.border,
              opacity: anim,
              transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
            },
          ]}
        >
          <Icon name={current.levelUp ? 'collection' : 'check'} color={current.levelUp ? p.accentText : p.success} size={22} />
          <View style={{ flex: 1 }}>
            <Txt weight="700" color={current.levelUp ? p.accentText : p.text}>
              {current.title}
            </Txt>
            {current.subtitle ? (
              <Txt variant="small" color={current.levelUp ? p.accentText : p.muted}>
                {current.subtitle}
              </Txt>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </CelebrateCtx.Provider>
  );
}

export function useCelebrate() {
  return useContext(CelebrateCtx);
}

const styles = StyleSheet.create({
  demo: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACE.lg, paddingVertical: 2, gap: SPACE.sm },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, marginTop: SPACE.sm, marginBottom: SPACE.lg },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  button: {
    minHeight: MIN_TOUCH + 8,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.sm,
    borderWidth: 1,
  },
  card: { borderRadius: RADIUS.lg, padding: SPACE.lg, borderWidth: StyleSheet.hairlineWidth },
  chip: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SPACE.md, borderRadius: RADIUS.pill, borderWidth: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACE.sm, paddingVertical: 3, borderRadius: RADIUS.pill, borderWidth: 1, alignSelf: 'flex-start' },
  stat: { flex: 1, borderRadius: RADIUS.md, padding: SPACE.md, borderWidth: StyleSheet.hairlineWidth, gap: 2, minWidth: 96 },
  input: { minHeight: MIN_TOUCH + 4, borderRadius: RADIUS.sm, borderWidth: 1, paddingHorizontal: SPACE.md, paddingVertical: SPACE.sm, fontSize: TYPE.body },
  segment: { flexDirection: 'row', borderRadius: RADIUS.sm, padding: 3 },
  segmentItem: { flex: 1, minHeight: MIN_TOUCH - 4, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.sm - 3, paddingHorizontal: 4 },
  toast: {
    position: 'absolute',
    left: SPACE.lg,
    right: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
});
