import Constants from 'expo-constants';
import { Share } from 'react-native';

const WEB_APP_URL: string = ((Constants.expoConfig?.extra?.webAppUrl as string | undefined) ?? '').replace(/\/+$/, '');

/**
 * Web URL for a shareable page, matching web's routes (`vi` is the default,
 * unprefixed locale). Null when WEB_APP_URL isn't configured.
 */
export function webUrl(path: string): string | null {
  return WEB_APP_URL ? `${WEB_APP_URL}${path}` : null;
}

/**
 * Native share sheet — mobile counterpart of web's ShareButton. Without a
 * configured web origin it still shares the text, so the button never dead-ends.
 */
export async function shareContent({ title, message, path }: { title: string; message: string; path: string }) {
  const url = webUrl(path);
  try {
    await Share.share({
      title,
      // iOS shows `url` as a rich link; Android only reads `message`, so the
      // link is appended there too.
      message: url ? `${message}\n${url}` : message,
      ...(url ? { url } : {}),
    });
  } catch {
    // User dismissed the sheet or the platform refused — nothing to report.
  }
}
