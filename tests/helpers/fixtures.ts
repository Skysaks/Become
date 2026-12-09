import type { OnboardingInput } from '@/application/profile';

export const onboarding = (over: Partial<OnboardingInput> = {}): OnboardingInput => ({
  locale: 'en',
  timezone: 'Europe/Paris',
  dimensions: ['discipline', 'emotional'],
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  dailyMinutes: 20,
  intensity: 'steady',
  campaignTemplateId: 'reset',
  startToday: true,
  ...over,
});
