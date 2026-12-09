import * as Crypto from 'expo-crypto';
import type { Clock, IdGenerator } from '@/domain/types';

/** The only place the app reads the wall clock. Domain and application code receive it injected. */
export const systemClock: Clock = { now: () => Date.now() };

export const uuidGenerator: IdGenerator = { next: () => Crypto.randomUUID() };
