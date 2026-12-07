import React, { useState } from 'react';
import { BookOpen, Cloud, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isCloudSyncConfigured } from '../../lib/storage';
import { ThemeSwitcher } from '../common/ThemeSwitcher';

type AuthMode = 'signin' | 'signup' | 'reset';

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    resetPassword,
    signInWithGoogle,
    signInGmailLocal,
    signInDemo,
    isGoogleOAuthConfigured,
    authError,
    authInfo,
    clearAuthMessages,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showGmailBox, setShowGmailBox] = useState(false);
  const [gmailAddress, setGmailAddress] = useState('');

  const cloudConfigured = isCloudSyncConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        await signUp(name, email, password);
      } else {
        const ok = await resetPassword(email, password);
        if (ok) {
          setPassword('');
          setMode('signin');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    clearAuthMessages();
    if (isGoogleOAuthConfigured) {
      setBusy(true);
      try {
        await signInWithGoogle();
      } finally {
        setBusy(false);
      }
    } else {
      setShowGmailBox((prev) => !prev);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 className="auth-title">Agrasandhani</h1>
            <p className="auth-subtitle">
              Document analysis, visual workspace &amp; linked research notes
            </p>
          </div>
          <ThemeSwitcher />
        </div>

        <div className="sync-notice" role="status">
          <Cloud size={15} />
          <span>
            {cloudConfigured
              ? 'Cloud sync enabled across your signed-in devices.'
              : 'Local & Demo Sync mode: your account and projects save on this device. Connect a sync backend in .env for multi-device cloud sync.'}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={handleGoogle}
          disabled={busy}
          style={{ marginBottom: 14 }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-1 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.3z"
            />
            <path
              fill="#34A853"
              d="M12 22c2.7 0 5-.9 6.7-2.5l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.9v2.6C4.6 19.7 8 22 12 22z"
            />
            <path
              fill="#FBBC05"
              d="M6.2 13.7c-.2-.6-.3-1.1-.3-1.7s.1-1.2.3-1.7V7.7H2.9C2.3 9 2 10.5 2 12s.3 3 .9 4.3l3.3-2.6z"
            />
            <path
              fill="#EA4335"
              d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 3 14.7 2 12 2 8 2 4.6 4.3 2.9 7.7l3.3 2.6C7 7.8 9.3 6 12 6z"
            />
          </svg>
          <span>
            {isGoogleOAuthConfigured
              ? 'Continue with Google (Gmail)'
              : 'Continue with Gmail'}
          </span>
        </button>

        {showGmailBox && !isGoogleOAuthConfigured && (
          <form
            className="auth-form"
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              marginBottom: 14,
            }}
            onSubmit={async (e) => {
              e.preventDefault();
              await signInGmailLocal(gmailAddress);
            }}
          >
            <p className="muted-text text-xs">
              Live Google OAuth requires <code>VITE_GOOGLE_CLIENT_ID</code> in{' '}
              <code>.env</code>. Enter your Gmail below for local sign-in:
            </p>
            <div className="inline-flex gap-2">
              <input
                type="email"
                value={gmailAddress}
                onChange={(e) => setGmailAddress(e.target.value)}
                placeholder="yourname@gmail.com"
                required
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 6,
                  background: 'var(--surface)',
                }}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Continue
              </button>
            </div>
          </form>
        )}

        <div className="auth-tabs auth-tabs-3" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`auth-tab ${mode === 'signin' ? 'active' : ''}`}
            onClick={() => {
              setMode('signin');
              clearAuthMessages();
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setMode('signup');
              clearAuthMessages();
            }}
          >
            Sign up
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'reset'}
            className={`auth-tab ${mode === 'reset' ? 'active' : ''}`}
            onClick={() => {
              setMode('reset');
              clearAuthMessages();
            }}
          >
            Reset
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'signup' && (
            <label className="field-label">
              <span>Full name</span>
              <div className="input-with-icon">
                <User size={16} />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ada Lovelace"
                  autoComplete="name"
                  required
                />
              </div>
            </label>
          )}

          <label className="field-label">
            <span>Email</span>
            <div className="input-with-icon">
              <Mail size={16} />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                autoComplete="email"
                required
              />
            </div>
          </label>

          <label className="field-label">
            <span>{mode === 'reset' ? 'New password' : 'Password'}</span>
            <div className="input-with-icon">
              <Lock size={16} />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete={
                  mode === 'signin' ? 'current-password' : 'new-password'
                }
                minLength={6}
                required
              />
            </div>
          </label>

          {authError && (
            <div className="form-error" role="alert">
              {authError}
            </div>
          )}

          {authInfo && (
            <div className="alert-banner alert-info" role="status">
              {authInfo}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={busy}
          >
            {busy
              ? 'Please wait…'
              : mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : 'Update password'}
          </button>
        </form>

        <div className="auth-divider">
          <span>or explore immediately</span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={() => void signInDemo()}
        >
          Continue with Demo Account
        </button>
      </div>
    </div>
  );
};

export default AuthScreen;
