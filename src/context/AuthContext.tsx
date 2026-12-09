import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ThemeMode, User, UserSettings } from '../types/agrasandhani';
import {
  DEFAULT_USER_SETTINGS,
  hashPassword,
  loadSessionUser,
  loadStoredUsers,
  makeId,
  saveSessionUser,
  saveStoredUsers,
  withDefaultSettings,
} from '../lib/storage';
import {
  getReadingModeMeta,
  isValidThemeMode,
  loadSavedTheme,
  saveGlobalTheme,
} from '../lib/themes';

interface AuthContextValue {
  user: User | null;
  activeTheme: ThemeMode;
  setReadingTheme: (theme: ThemeMode) => void;
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  authError: string | null;
  authInfo: string | null;
  isGoogleOAuthConfigured: boolean;
  clearAuthMessages: () => void;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  resetPassword: (email: string, newPassword: string) => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signInGmailLocal: (email: string, displayName?: string) => Promise<boolean>;
  updateProfileAndSettings: (patch: {
    name?: string;
    settings?: Partial<UserSettings>;
  }) => void;
  signInDemo: () => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(() => loadSessionUser());
  const [guestTheme, setGuestTheme] = useState<ThemeMode>(() => loadSavedTheme());
  const [guestSettings, setGuestSettings] = useState<UserSettings>(() => {
    try {
      const raw = localStorage.getItem('agrasandhani_guest_settings_v2');
      return withDefaultSettings(raw ? (JSON.parse(raw) as Partial<UserSettings>) : null);
    } catch {
      return withDefaultSettings(null);
    }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const activeTheme: ThemeMode = isValidThemeMode(user?.settings?.theme)
    ? user.settings.theme
    : guestTheme;

  const settings: UserSettings = user
    ? withDefaultSettings(user.settings)
    : guestSettings;

  // Apply dynamic appearance/identity settings to <html> + court API config.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-ui-scale', settings.uiTextSize ?? 'm');
    root.setAttribute('data-handedness', settings.handedness ?? 'right');
    root.setAttribute('data-reduce-motion', settings.reduceMotion ? 'true' : 'false');
    document.title = settings.displayName?.trim() || 'Agrasandhani';
    try {
      localStorage.setItem(
        'agrasandhani_court_api_config_v2',
        JSON.stringify({
          baseUrl: settings.courtApiBaseUrl ?? '',
          apiKey: settings.courtApiKey ?? '',
        })
      );
    } catch {
      // Storage unavailable (private mode) — env fallback still applies.
    }
  }, [settings]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeTheme);
    saveGlobalTheme(activeTheme);

    if (Capacitor.isNativePlatform()) {
      const meta = getReadingModeMeta(activeTheme);
      void StatusBar.setStyle({
        style: meta.isDark ? Style.Dark : Style.Light,
      }).catch(() => undefined);
      if (Capacitor.getPlatform() === 'android') {
        void StatusBar.setBackgroundColor({ color: meta.statusBarHex }).catch(
          () => undefined
        );
      }
    }
  }, [activeTheme]);

  const clearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthInfo(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setAuthInfo(null);
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      setAuthError('Please enter your email and password.');
      return false;
    }
    const found = loadStoredUsers().find(
      (u) => u.email.toLowerCase() === normalized
    );
    if (!found || found.passwordHash !== hashPassword(password)) {
      setAuthError('Invalid email or password.');
      return false;
    }
    const sessionUser: User = {
      id: found.id,
      name: found.name,
      email: found.email,
      settings: { ...DEFAULT_USER_SETTINGS, ...(found.settings ?? {}) },
      createdAt: found.createdAt,
      isDemo: found.isDemo,
    };
    saveSessionUser(sessionUser);
    setUser(sessionUser);
    return true;
  }, []);

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      setAuthError(null);
      setAuthInfo(null);
      const cleanName = name.trim();
      const normalized = email.trim().toLowerCase();
      if (!cleanName || !normalized || password.length < 6) {
        setAuthError(
          'Enter your name, a valid email, and a password of at least 6 characters.'
        );
        return false;
      }
      const existing = loadStoredUsers();
      if (existing.some((u) => u.email.toLowerCase() === normalized)) {
        setAuthError('An account with this email already exists.');
        return false;
      }
      const newUser: User = {
        id: makeId('usr'),
        name: cleanName,
        email: normalized,
        settings: { ...DEFAULT_USER_SETTINGS, theme: guestTheme },
        createdAt: new Date().toISOString(),
      };
      saveStoredUsers([
        ...existing,
        { ...newUser, passwordHash: hashPassword(password) },
      ]);
      saveSessionUser(newUser);
      setUser(newUser);
      return true;
    },
    [guestTheme]
  );

  const resetPassword = useCallback(
    async (email: string, newPassword: string) => {
      setAuthError(null);
      setAuthInfo(null);
      const normalized = email.trim().toLowerCase();
      if (!normalized || newPassword.length < 6) {
        setAuthError(
          'Enter your account email and a new password (min 6 characters).'
        );
        return false;
      }
      const users = loadStoredUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === normalized);
      if (idx < 0) {
        setAuthError('No local account found for that email address.');
        return false;
      }
      users[idx] = {
        ...users[idx],
        passwordHash: hashPassword(newPassword),
      };
      saveStoredUsers(users);
      setAuthInfo('Password updated. You can now sign in with your new password.');
      return true;
    },
    []
  );

  const updateProfileAndSettings = useCallback(
    (patch: { name?: string; settings?: Partial<UserSettings> }) => {
      if (patch.settings?.theme) {
        setGuestTheme(patch.settings.theme);
      }
      if (!user) return;
      const updated: User = {
        ...user,
        name: patch.name !== undefined ? patch.name : user.name,
        settings: {
          ...user.settings,
          ...(patch.settings ?? {}),
        },
      };
      saveSessionUser(updated);
      setUser(updated);
      if (!user.isDemo) {
        const users = loadStoredUsers();
        const idx = users.findIndex((u) => u.id === user.id);
        if (idx >= 0) {
          users[idx] = { ...users[idx], ...updated };
          saveStoredUsers(users);
        }
      }
    },
    [user]
  );

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      if (patch.theme && isValidThemeMode(patch.theme)) {
        setGuestTheme(patch.theme);
        saveGlobalTheme(patch.theme);
      }
      if (user) {
        updateProfileAndSettings({ settings: patch });
      } else {
        setGuestSettings((prev) => {
          const next = withDefaultSettings({ ...prev, ...patch });
          try {
            localStorage.setItem('agrasandhani_guest_settings_v2', JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
    },
    [user, updateProfileAndSettings]
  );

  const setReadingTheme = useCallback(
    (theme: ThemeMode) => {
      setGuestTheme(theme);
      saveGlobalTheme(theme);
      if (user) {
        updateProfileAndSettings({ settings: { theme } });
      }
    },
    [user, updateProfileAndSettings]
  );

  const signInDemo = useCallback(async () => {
    setAuthError(null);
    setAuthInfo(null);
    const demoUser: User = {
      id: 'usr_demo_researcher',
      name: 'Demo Researcher',
      email: 'demo@agrasandhani.app',
      settings: { ...DEFAULT_USER_SETTINGS, theme: guestTheme },
      createdAt: '2026-01-01T00:00:00.000Z',
      isDemo: true,
    };
    saveSessionUser(demoUser);
    setUser(demoUser);
  }, [guestTheme]);

  const isGoogleOAuthConfigured = false;

  const signInGmailLocal = useCallback(
    async (email: string, displayName?: string) => {
      setAuthError(null);
      setAuthInfo(null);
      const normalized = email.trim().toLowerCase();
      if (!normalized || !normalized.includes('@')) {
        setAuthError('Please enter a valid Gmail address.');
        return false;
      }
      const cleanName =
        displayName?.trim() || normalized.split('@')[0].replace(/[._-]+/g, ' ');
      const gmailUser: User = {
        id: `usr_gmail_${hashPassword(normalized)}`,
        name: cleanName,
        email: normalized,
        settings: { ...DEFAULT_USER_SETTINGS, theme: guestTheme },
        createdAt: new Date().toISOString(),
        isDemo: true,
      };
      saveSessionUser(gmailUser);
      setUser(gmailUser);
      return true;
    },
    [guestTheme]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthInfo(null);
    setAuthError(
      'Live Google OAuth requires VITE_GOOGLE_CLIENT_ID in .env. Use the local Gmail sign-in below to test immediately.'
    );
    return false;
  }, []);

  const signOut = useCallback(() => {
    saveSessionUser(null);
    setUser(null);
    setAuthError(null);
    setAuthInfo(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        activeTheme,
        setReadingTheme,
        authError,
        authInfo,
        isGoogleOAuthConfigured,
        clearAuthMessages,
        signIn,
        signUp,
        resetPassword,
        signInWithGoogle,
        signInGmailLocal,
        updateProfileAndSettings,
        settings,
        updateSettings,
        settingsOpen,
        setSettingsOpen,
        signInDemo,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
