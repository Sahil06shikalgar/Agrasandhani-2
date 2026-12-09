export type DeviceKind =
  | 'ipad'
  | 'iphone'
  | 'android-tablet'
  | 'android-phone'
  | 'desktop';

export type FormFactor = 'tablet' | 'phone' | 'desktop';

export interface DeviceProfile {
  deviceKind: DeviceKind;
  label: string;
  os: string;
  formFactor: FormFactor;
  isTouchCapable: boolean;
  maxTouchPoints: number;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  hasFinePointer: boolean;
  hasCoarsePointer: boolean;
  perfTier: 'low' | 'standard';
  platformHint: string;
}

export interface DeviceEnv {
  userAgent?: string;
  platformHint?: string;
  maxTouchPoints?: number;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  screenWidth?: number;
  screenHeight?: number;
  devicePixelRatio?: number;
  hasFinePointer?: boolean;
  hasCoarsePointer?: boolean;
}

function browserEnv(): DeviceEnv {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  let hasFinePointer: boolean | undefined;
  let hasCoarsePointer: boolean | undefined;
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      hasFinePointer = window.matchMedia('(pointer: fine)').matches;
      hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    }
  } catch {
    hasFinePointer = undefined;
    hasCoarsePointer = undefined;
  }
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    screenWidth: typeof window !== 'undefined' ? window.screen?.width : undefined,
    screenHeight: typeof window !== 'undefined' ? window.screen?.height : undefined,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : undefined,
    hasFinePointer,
    hasCoarsePointer,
  };
}

export function detectDeviceProfile(env: DeviceEnv = {}): DeviceProfile {
  const merged: DeviceEnv = { ...browserEnv(), ...env };
  const ua = merged.userAgent ?? '';
  const platformHint = merged.platformHint ?? '';
  const maxTouchPoints = merged.maxTouchPoints ?? 0;
  const screenWidth = merged.screenWidth ?? 0;
  const screenHeight = merged.screenHeight ?? 0;
  const longest = Math.max(screenWidth, screenHeight);

  const hasFinePointer = merged.hasFinePointer ?? false;
  const hasCoarsePointer =
    merged.hasCoarsePointer ?? (maxTouchPoints > 0 && !hasFinePointer);

  let deviceKind: DeviceKind;
  let label: string;
  let os: string;
  let formFactor: FormFactor;

  const isAndroid = /Android/i.test(ua) || platformHint === 'android';
  const isIPadUA =
    /iPad/i.test(ua) ||
    platformHint === 'ios' ||
    // iPadOS 13+ Safari sends a desktop Macintosh UA; touch points give it away.
    (/Macintosh/i.test(ua) && maxTouchPoints > 1);

  if (isIPadUA) {
    deviceKind = 'ipad';
    label = 'iPad';
    os = 'iPadOS';
    formFactor = 'tablet';
  } else if (/iPhone|iPod/i.test(ua)) {
    deviceKind = 'iphone';
    label = 'iPhone';
    os = 'iOS';
    formFactor = 'phone';
  } else if (isAndroid) {
    os = 'Android';
    const tabletSized = longest >= 600;
    if (tabletSized && !/Mobile/i.test(ua)) {
      deviceKind = 'android-tablet';
      label = 'Android tablet';
      formFactor = 'tablet';
    } else {
      deviceKind = 'android-phone';
      label = 'Android phone';
      formFactor = 'phone';
    }
  } else {
    deviceKind = 'desktop';
    label = 'Desktop';
    formFactor = 'desktop';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    else os = 'Desktop';
  }

  const hardwareConcurrency = merged.hardwareConcurrency ?? null;
  const deviceMemory = merged.deviceMemory ?? null;
  const perfTier: DeviceProfile['perfTier'] =
    (hardwareConcurrency !== null && hardwareConcurrency <= 4) ||
    (deviceMemory !== null && deviceMemory <= 3)
      ? 'low'
      : 'standard';

  return {
    deviceKind,
    label,
    os,
    formFactor,
    isTouchCapable: maxTouchPoints > 0,
    maxTouchPoints,
    hardwareConcurrency,
    deviceMemory,
    screenWidth,
    screenHeight,
    devicePixelRatio: merged.devicePixelRatio ?? 1,
    hasFinePointer,
    hasCoarsePointer,
    perfTier,
    platformHint,
  };
}

export type DetectedInput = 'pencil' | 'mouse' | 'touch';
export type InputOverride = 'auto' | DetectedInput;

export function inputFromPointerType(pointerType: string): DetectedInput | null {
  if (pointerType === 'pen') return 'pencil';
  if (pointerType === 'mouse') return 'mouse';
  if (pointerType === 'touch') return 'touch';
  return null;
}

export function defaultInputForProfile(profile: DeviceProfile): DetectedInput {
  if (profile.hasFinePointer && !profile.hasCoarsePointer) return 'mouse';
  if (profile.isTouchCapable) return 'touch';
  return 'mouse';
}
