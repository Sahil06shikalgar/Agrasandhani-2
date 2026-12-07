import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.agrasandhani',
  appName: 'Agrasandhani',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    path: 'com.agrasandhani/ios',
    contentInset: 'automatic',
    allowsLinkPreview: false,
    scrollEnabled: false,
    zoomEnabled: false,
  },
  android: {
    path: 'com.agrasandhani/android',
    allowMixedContent: false,
    backgroundColor: '#FFFFFF',
    zoomEnabled: false,
  },
  plugins: {
    Keyboard: {
      resize: 'none',
      resizeOnFullScreen: false,
    },
  },
};

export default config;
