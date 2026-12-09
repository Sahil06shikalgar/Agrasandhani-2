import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Capacitor } from '@capacitor/core';
import {
  defaultInputForProfile,
  detectDeviceProfile,
  inputFromPointerType,
  type DetectedInput,
  type DeviceProfile,
  type InputOverride,
} from '../lib/deviceProfile';

const OVERRIDE_STORAGE_KEY = 'agrasandhani_input_override_v2';

export type { DetectedInput, InputOverride } from '../lib/deviceProfile';

export interface InputUsageCounts {
  pencil: number;
  mouse: number;
  touch: number;
}

export interface DeviceContextValue {
  profile: DeviceProfile;
  liveInput: DetectedInput;
  effectiveInput: DetectedInput;
  override: InputOverride;
  setOverride: (value: InputOverride) => void;
  counts: InputUsageCounts;
}

const DeviceContext = createContext<DeviceContextValue | null>(null);

function loadOverride(): InputOverride {
  try {
    const raw = localStorage.getItem(OVERRIDE_STORAGE_KEY);
    if (raw === 'pencil' || raw === 'mouse' || raw === 'touch') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export const DeviceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [profile] = useState<DeviceProfile>(() =>
    detectDeviceProfile({
      platformHint: Capacitor.isNativePlatform()
        ? Capacitor.getPlatform()
        : 'web',
    })
  );
  const [override, setOverrideState] = useState<InputOverride>(loadOverride);
  const [liveInput, setLiveInput] = useState<DetectedInput>(() =>
    defaultInputForProfile(profile)
  );
  const [counts, setCounts] = useState<InputUsageCounts>({
    pencil: 0,
    mouse: 0,
    touch: 0,
  });
  const liveInputRef = useRef(liveInput);
  liveInputRef.current = liveInput;

  const setOverride = useCallback((value: InputOverride) => {
    setOverrideState(value);
    try {
      if (value === 'auto') {
        localStorage.removeItem(OVERRIDE_STORAGE_KEY);
      } else {
        localStorage.setItem(OVERRIDE_STORAGE_KEY, value);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const detected = inputFromPointerType(e.pointerType ?? '');
      if (!detected) return;
      if (detected !== liveInputRef.current) {
        setLiveInput(detected);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const detected = inputFromPointerType(e.pointerType ?? '');
      if (!detected) return;
      setCounts((prev) => ({ ...prev, [detected]: prev[detected] + 1 }));
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  const effectiveInput: DetectedInput =
    override === 'auto' ? liveInput : override;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.device = profile.deviceKind;
    root.dataset.form = profile.formFactor;
    root.dataset.perf = profile.perfTier;
    root.dataset.input = effectiveInput;
  }, [profile, effectiveInput]);

  const value = useMemo<DeviceContextValue>(
    () => ({
      profile,
      liveInput,
      effectiveInput,
      override,
      setOverride,
      counts,
    }),
    [profile, liveInput, effectiveInput, override, setOverride, counts]
  );

  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
};

let fallbackCache: DeviceContextValue | null = null;

function getFallbackDevice(): DeviceContextValue {
  if (!fallbackCache) {
    const profile = detectDeviceProfile();
    const input = defaultInputForProfile(profile);
    fallbackCache = {
      profile,
      liveInput: input,
      effectiveInput: input,
      override: 'auto',
      setOverride: () => {},
      counts: { pencil: 0, mouse: 0, touch: 0 },
    };
  }
  return fallbackCache;
}

export function useDevice(): DeviceContextValue {
  const ctx = useContext(DeviceContext);
  // Components rendered outside the provider (standalone PdfPageView in
  // tests/tools) fall back to a freshly detected profile instead of crashing.
  return ctx ?? getFallbackDevice();
}
