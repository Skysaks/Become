export type FocusStatus = 'running' | 'paused' | 'finished';

export interface FocusState {
  status: FocusStatus;
  /** Milliseconds accumulated across completed running segments. */
  accumulatedMs: number;
  /** Epoch ms when the current running segment began, else null. */
  activeSinceMs: number | null;
}

/** Elapsed time from timestamps, never from accumulated ticks, so process death cannot drift it. */
export function elapsedMs(state: FocusState, nowMs: number): number {
  const running = state.status === 'running' && state.activeSinceMs !== null ? Math.max(0, nowMs - state.activeSinceMs) : 0;
  return Math.max(0, state.accumulatedMs) + running;
}

export type FocusTransitionError = 'not_running' | 'not_paused' | 'already_finished';

export function pauseFocus(state: FocusState, nowMs: number): FocusState | FocusTransitionError {
  if (state.status === 'finished') return 'already_finished';
  if (state.status !== 'running') return 'not_running';
  return { status: 'paused', accumulatedMs: elapsedMs(state, nowMs), activeSinceMs: null };
}

export function resumeFocus(state: FocusState, nowMs: number): FocusState | FocusTransitionError {
  if (state.status === 'finished') return 'already_finished';
  if (state.status !== 'paused') return 'not_paused';
  return { status: 'running', accumulatedMs: state.accumulatedMs, activeSinceMs: nowMs };
}

export function finishFocus(state: FocusState, nowMs: number): FocusState | FocusTransitionError {
  if (state.status === 'finished') return 'already_finished';
  return { status: 'finished', accumulatedMs: elapsedMs(state, nowMs), activeSinceMs: null };
}

export function formatDuration(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
