import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export const WEB_BROWSER_START_URL = 'https://www.google.com';

/**
 * Opens an external reference URL using the native in-app browser sheet on
 * iPadOS / Android (SFSafariViewController / Custom Tabs) or a new tab on web.
 */
export async function openInAppBrowser(
  url: string = WEB_BROWSER_START_URL
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url, presentationStyle: 'fullscreen' });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
