import { describe, expect, it } from 'vitest';
import { detectDeviceProfile } from '../src/lib/deviceProfile';

describe('detectDeviceProfile', () => {
  it('identifies an iPad from its user agent', () => {
    const p = detectDeviceProfile({
      userAgent:
        'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
      screenWidth: 834,
      screenHeight: 1112,
      hardwareConcurrency: 8,
      deviceMemory: 8,
    });
    expect(p.deviceKind).toBe('ipad');
    expect(p.formFactor).toBe('tablet');
    expect(p.os).toBe('iPadOS');
    expect(p.isTouchCapable).toBe(true);
  });

  it('identifies iPadOS desktop-class Safari (Macintosh UA + touch)', () => {
    const p = detectDeviceProfile({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      maxTouchPoints: 5,
      screenWidth: 1180,
      screenHeight: 820,
    });
    expect(p.deviceKind).toBe('ipad');
    expect(p.formFactor).toBe('tablet');
  });

  it('identifies an Android tablet', () => {
    const p = detectDeviceProfile({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      maxTouchPoints: 5,
      screenWidth: 1200,
      screenHeight: 1920,
    });
    expect(p.deviceKind).toBe('android-tablet');
    expect(p.formFactor).toBe('tablet');
    expect(p.os).toBe('Android');
  });

  it('identifies an Android phone', () => {
    const p = detectDeviceProfile({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
      screenWidth: 412,
      screenHeight: 915,
    });
    expect(p.deviceKind).toBe('android-phone');
    expect(p.formFactor).toBe('phone');
  });

  it('identifies a desktop with fine pointer and no touch', () => {
    const p = detectDeviceProfile({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      maxTouchPoints: 0,
      hasFinePointer: true,
      hasCoarsePointer: false,
      screenWidth: 1440,
      screenHeight: 900,
      hardwareConcurrency: 8,
    });
    expect(p.deviceKind).toBe('desktop');
    expect(p.formFactor).toBe('desktop');
    expect(p.os).toBe('Windows');
    expect(p.hasFinePointer).toBe(true);
    expect(p.perfTier).toBe('standard');
  });

  it('flags low-end hardware as low perf tier', () => {
    const p = detectDeviceProfile({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      hardwareConcurrency: 2,
      deviceMemory: 2,
    });
    expect(p.perfTier).toBe('low');
  });
});
