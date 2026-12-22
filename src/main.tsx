import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { App } from './App';
import { migrateLegacyBranding } from './lib/migration';
import { requestPersistentStorage } from './lib/storage';
import './styles/app.css';

if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
      if ('caches' in window) {
        void caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => undefined);
      }
      return;
    }
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => undefined);
  });
}

async function bootstrap(): Promise<void> {
  try {
    await migrateLegacyBranding();
  } catch {
    // Never block startup on a migration failure.
  }

  void requestPersistentStorage();

  // Prevent native browser/WebKit viewport pinch-zoom & gesture resizing on iPad/tablet
  const preventGestureZoom = (e: Event) => {
    e.preventDefault();
  };
  document.addEventListener('gesturestart', preventGestureZoom, { passive: false });
  document.addEventListener('gesturechange', preventGestureZoom, { passive: false });
  document.addEventListener('gestureend', preventGestureZoom, { passive: false });

  const rootElement = document.getElementById('root');
  if (!rootElement) return;

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );

  if (Capacitor.isNativePlatform()) {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        void SplashScreen.hide().catch(() => undefined);
      });
    });
  }
}

void bootstrap();
