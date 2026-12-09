import { Redirect } from 'expo-router';

/** Unknown routes (including file:// paths in the offline web preview) go back to the app root. */
export default function NotFound() {
  return <Redirect href="/" />;
}
