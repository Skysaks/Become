import { getCalendars, getLocales } from 'expo-localization';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, AppState, useColorScheme } from 'react-native';
import { runUseCase, type AppContext, type UseCaseResult } from '@/application/context';
import { seedDemo } from '@/application/demo';
import { initialize } from '@/application/profile';
import { resetProfile } from '@/application/transfer';
import { getCatalog } from '@/content/catalog';
import type { Database } from '@/data/db';
import { migrate } from '@/data/migrations';
import { deleteAppDatabase, openAppDatabase } from '@/data/openDatabase';
import { getMeta, getPreferences, getProfile, setMeta } from '@/data/repo';
import { isValidTimeZone, localDateOf } from '@/domain/dates';
import type { Locale } from '@/domain/types';
import { makeT, type Translate } from '@/i18n';
import { deleteAppFiles } from '@/integrations/files';
import { systemClock, uuidGenerator } from '@/integrations/runtime';
import { DARK, LIGHT, type Palette } from './theme';

export const REAL_DB = 'become.db';
export const DEMO_DB = 'become-demo.db';
export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.1.0';

export type Mode = 'real' | 'demo';

export interface AppApi {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  ctx: AppContext | null;
  mode: Mode;
  version: number;
  hasProfile: boolean;
  locale: Locale;
  scheme: 'dark' | 'light';
  palette: Palette;
  reducedMotion: boolean;
  deviceTimeZone: string;
  t: Translate;
  bump(): void;
  reloadSettings(): Promise<void>;
  run<T>(fn: (ctx: AppContext) => Promise<T>): Promise<UseCaseResult<T>>;
  enterDemo(): Promise<void>;
  exitDemo(): Promise<void>;
  eraseEverything(): Promise<void>;
  setDraftLocale(locale: Locale): void;
}

const Ctx = createContext<AppApi | null>(null);

export function deviceLocale(): Locale {
  return getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'en';
}

export function deviceTimeZone(): string {
  const tz = getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isValidTimeZone(tz) ? tz : 'UTC';
}

function makeContext(db: Database, onChange: () => void): AppContext {
  return { db, clock: systemClock, ids: uuidGenerator, catalog: getCatalog(), onChange };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [status, setStatus] = useState<AppApi['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [ctx, setCtx] = useState<AppContext | null>(null);
  const [mode, setMode] = useState<Mode>('real');
  const [version, setVersion] = useState(0);
  const [hasProfile, setHasProfile] = useState(false);
  const [locale, setLocale] = useState<Locale>(deviceLocale());
  const [themePref, setThemePref] = useState<'system' | 'light' | 'dark'>('system');
  const [prefReducedMotion, setPrefReducedMotion] = useState(false);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const realDb = useRef<Database | null>(null);
  const demoDb = useRef<Database | null>(null);
  const lastDate = useRef<string>('');

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const loadSettings = useCallback(async (c: AppContext) => {
    const p = await getProfile(c.db);
    setHasProfile(!!p);
    if (p) {
      setLocale(p.locale);
      setThemePref(p.theme);
      const prefs = await getPreferences(c.db, p.id);
      setPrefReducedMotion(prefs?.reduced_motion === 1);
    } else {
      setThemePref('system');
      setPrefReducedMotion(false);
    }
  }, []);

  const activate = useCallback(
    async (db: Database, m: Mode) => {
      const c = makeContext(db, bump);
      await initialize(c);
      setCtx(c);
      setMode(m);
      await loadSettings(c);
      lastDate.current = localDateOf(Date.now(), deviceTimeZone());
      bump();
    },
    [bump, loadSettings],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const real = await openAppDatabase(REAL_DB);
        await migrate(real);
        realDb.current = real;
        const savedMode = (await getMeta(real, 'mode')) === 'demo' ? 'demo' : 'real';
        if (savedMode === 'demo') {
          const demo = await openAppDatabase(DEMO_DB);
          await migrate(demo);
          demoDb.current = demo;
          if (!(await getProfile(demo))) await seedDemo(makeContext(demo, () => undefined), deviceLocale(), deviceTimeZone());
          if (!cancelled) await activate(demo, 'demo');
        } else if (!cancelled) await activate(real, 'real');
        if (!cancelled) setStatus('ready');
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activate]);

  // Foreground and date rollover: generate missing dates transactionally, then refresh views.
  useEffect(() => {
    const onActive = async () => {
      if (!ctx) return;
      await runUseCase(() => initialize(ctx));
      lastDate.current = localDateOf(Date.now(), deviceTimeZone());
      bump();
    };
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void onActive();
    });
    const timer = setInterval(() => {
      const d = localDateOf(Date.now(), deviceTimeZone());
      if (d !== lastDate.current) void onActive();
    }, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [ctx, bump]);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setSystemReducedMotion).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReducedMotion);
    return () => sub.remove();
  }, []);

  const reloadSettings = useCallback(async () => {
    if (ctx) await loadSettings(ctx);
    bump();
  }, [ctx, loadSettings, bump]);

  const run = useCallback(
    async <T,>(fn: (c: AppContext) => Promise<T>): Promise<UseCaseResult<T>> => {
      if (!ctx) return { ok: false, error: 'no_profile', message: 'Not ready' };
      return runUseCase(() => fn(ctx));
    },
    [ctx],
  );

  const enterDemo = useCallback(async () => {
    if (!realDb.current) return;
    setStatus('loading');
    try {
      await deleteAppDatabase(DEMO_DB);
      const demo = await openAppDatabase(DEMO_DB);
      await migrate(demo);
      await resetProfile(makeContext(demo, () => undefined));
      await seedDemo(makeContext(demo, () => undefined), locale, deviceTimeZone());
      demoDb.current = demo;
      await setMeta(realDb.current, 'mode', 'demo');
      await activate(demo, 'demo');
      setStatus('ready');
      router.replace('/today');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, [activate, locale]);

  const exitDemo = useCallback(async () => {
    if (!realDb.current) return;
    setStatus('loading');
    await setMeta(realDb.current, 'mode', 'real');
    try {
      await demoDb.current?.close();
    } catch {
      // ignore
    }
    demoDb.current = null;
    await deleteAppDatabase(DEMO_DB);
    await activate(realDb.current, 'real');
    setStatus('ready');
    router.replace('/');
  }, [activate]);

  const eraseEverything = useCallback(async () => {
    if (!realDb.current) return;
    setStatus('loading');
    await resetProfile(makeContext(realDb.current, () => undefined));
    try {
      await demoDb.current?.close();
    } catch {
      // ignore
    }
    demoDb.current = null;
    await deleteAppDatabase(DEMO_DB);
    deleteAppFiles();
    await activate(realDb.current, 'real');
    setStatus('ready');
    router.replace('/');
  }, [activate]);

  const reducedMotion = prefReducedMotion || systemReducedMotion;
  const scheme: 'dark' | 'light' = themePref === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : themePref;
  const t = useMemo(() => makeT(locale), [locale]);

  const api: AppApi = {
    status,
    error,
    ctx,
    mode,
    version,
    hasProfile,
    locale,
    scheme,
    palette: scheme === 'dark' ? DARK : LIGHT,
    reducedMotion,
    deviceTimeZone: deviceTimeZone(),
    t,
    bump,
    reloadSettings,
    run,
    enterDemo,
    exitDemo,
    eraseEverything,
    setDraftLocale: setLocale,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApp(): AppApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}
