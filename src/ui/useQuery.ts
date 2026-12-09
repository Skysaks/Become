import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppContext } from '@/application/context';
import { useApp } from './AppProvider';

interface QueryState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

/**
 * Loads data from SQLite via a use case. Re-runs after every committed write (version bump),
 * when the screen regains focus, and when deps change. Never shows fabricated placeholder data.
 */
export function useQuery<T>(fn: (ctx: AppContext) => Promise<T>, deps: readonly unknown[] = []) {
  const { ctx, version } = useApp();
  const [state, setState] = useState<QueryState<T>>({ data: undefined, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  const depKey = JSON.stringify(deps);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!ctx) return;
    let cancelled = false;
    fnRef.current(ctx).then(
      (data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      },
      (e: unknown) => {
        if (!cancelled) setState((s) => ({ data: s.data, error: e instanceof Error ? e.message : String(e), loading: false }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ctx, version, depKey, tick]);

  useFocusEffect(
    useCallback(() => {
      setTick((n) => n + 1);
    }, []),
  );

  const reload = useCallback(async () => {
    setTick((n) => n + 1);
  }, []);

  return { data: state.data, error: state.error, loading: state.loading && state.data === undefined, reload };
}
