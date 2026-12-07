import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Exports a file on both Web (<a download>) and Capacitor Native iPadOS/Android Tablet
 * (Filesystem cache write + native Share sheet).
 */
export async function exportBinaryFile(
  bytes: Uint8Array,
  filename: string,
  mimeType: string
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const result = await Filesystem.writeFile({
        path: safeName,
        data: uint8ToBase64(bytes),
        directory: Directory.Cache,
      });
      await Share.share({
        title: safeName,
        url: result.uri,
        dialogTitle: `Share ${safeName}`,
      });
      return;
    } catch {
      // Fallback to browser blob trigger if native share is dismissed or unavailable
    }
  }

  const blob = new Blob([bytes.slice()], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportTextFile(
  content: string,
  filename: string,
  mimeType: string
): Promise<void> {
  return exportBinaryFile(new TextEncoder().encode(content), filename, mimeType);
}
