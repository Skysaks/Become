import { Redirect } from 'expo-router';
import { useApp } from '@/ui/AppProvider';

export default function Index() {
  const { status, hasProfile } = useApp();
  if (status !== 'ready') return null;
  return <Redirect href={hasProfile ? '/today' : '/welcome'} />;
}
