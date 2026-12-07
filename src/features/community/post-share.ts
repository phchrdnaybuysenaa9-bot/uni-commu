import { Platform } from 'react-native';
import * as Linking from 'expo-linking';

export function postShareUrl(id: string) {
  const path = `/post/${encodeURIComponent(id)}`;
  const configured = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '');
  if (configured && /^https?:\/\//.test(configured))
    return `${configured}${path}`;
  if (Platform.OS === 'web' && typeof window !== 'undefined')
    return `${window.location.origin}${path}`;
  return Linking.createURL(path);
}
