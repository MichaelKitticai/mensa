import { useEffect, useRef, useState } from 'react';
import {
  getStaffSession,
  onStaffAuthChange,
  fetchOwnProfile,
  signInStaffWithPassword,
  requestStaffPasswordReset,
  updateStaffPassword,
  signOutStaff
} from '../supabase.js';
import CounterStaffDashboard from './CounterStaffDashboard.jsx';
import AdminDashboard from './AdminDashboard.jsx';
import KitchenStaffDashboard from './KitchenStaffDashboard.jsx';

const ROLE_LABELS = {
  admin: 'Admin',
  counter_staff: 'Counter Staff',
  kitchen_staff: 'Kitchen Staff'
};

function ForgotPasswordForm({ onBack }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);

  const submit = async e => {
    e.preventDefault();
    if (!email.trim()) return;
    setState('sending');
    setError(null);
    try {
      await requestStaffPasswordReset(email.trim());
      setState('sent');
    } catch (err) {
      setError(err.message || 'Could not send the reset link.');
      setState('idle');
    }
  };

  if (state === 'sent') {
    return (
      <>
        <h1>Check your email</h1>
        <p>We sent a password reset link to <b>{email}</b>. Open it on this device to continue.</p>
        <button type="button" onClick={onBack}>Back to sign in</button>
      </>
    );
  }

  return (
    <>
      <h1>Reset password</h1>
      <p>Enter your staff email and we'll send you a reset link.</p>
      <form onSubmit={submit}>
        <input
          type="email"
          required
          placeholder="you@uzima.edu"
          value={email}
          onChange={e => setEmail(e.target.value)}
          disabled={state === 'sending'}
        />
        <button type="submit" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
      {error && <div className="admin-auth-error">{error}</div>}
      <button type="button" onClick={onBack} style={{ marginTop: 12 }}>Back to sign in</button>
    </>
  );
}

function LoginScreen() {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);

  const submit = async e => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setState('signing_in');
    setError(null);
    try {
      await signInStaffWithPassword(email.trim(), password);
    } catch (err) {
      setError(err.message || 'Could not sign in.');
      setState('idle');
    }
  };

  return (
    <div className="admin-auth-shell">
      <div className="admin-auth-card">
        {mode === 'forgot' ? (
          <ForgotPasswordForm onBack={() => setMode('signin')} />
        ) : (
          <>
            <h1>Mensa Staff</h1>
            <p>Sign in with your staff email and password.</p>
            <form onSubmit={submit}>
              <input
                type="email"
                required
                placeholder="you@uzima.edu"
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={state === 'signing_in'}
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                disabled={state === 'signing_in'}
              />
              <button type="submit" disabled={state === 'signing_in'}>
                {state === 'signing_in' ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            {error && <div className="admin-auth-error">{error}</div>}
            <button type="button" onClick={() => setMode('forgot')} style={{ marginTop: 12 }}>
              Forgot password?
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function SetNewPasswordScreen({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);

  const submit = async e => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setState('saving');
    setError(null);
    try {
      await updateStaffPassword(password);
      onDone();
    } catch (err) {
      setError(err.message || 'Could not set password.');
      setState('idle');
    }
  };

  return (
    <div className="admin-auth-shell">
      <div className="admin-auth-card">
        <h1>Set a new password</h1>
        <p>Choose a password for your Mensa Staff account.</p>
        <form onSubmit={submit}>
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            disabled={state === 'saving'}
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Confirm password"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            disabled={state === 'saving'}
          />
          <button type="submit" disabled={state === 'saving'}>
            {state === 'saving' ? 'Saving…' : 'Set password'}
          </button>
        </form>
        {error && <div className="admin-auth-error">{error}</div>}
      </div>
    </div>
  );
}

function UnauthorizedScreen({ onSignOut }) {
  return (
    <div className="admin-auth-shell">
      <div className="admin-auth-card">
        <h1>No staff access</h1>
        <p>This account isn't set up as staff or admin. Ask an admin to grant access.</p>
        <button onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [status, setStatus] = useState('loading');
  const [profile, setProfile] = useState(null);
  const recoveryRef = useRef(false);

  const loadProfile = async () => {
    try {
      const p = await fetchOwnProfile();
      if (recoveryRef.current) return;
      if (p.role in ROLE_LABELS) {
        setProfile(p);
        setStatus('ready');
      } else {
        setStatus('unauthorized');
      }
    } catch {
      if (recoveryRef.current) return;
      setStatus('unauthorized');
    }
  };

  const handleRecoveryDone = () => {
    recoveryRef.current = false;
    loadProfile();
  };

  useEffect(() => {
    let cancelled = false;

    getStaffSession().then(session => {
      if (cancelled || recoveryRef.current) return;
      if (session) loadProfile();
      else setStatus('signed_out');
    });

    const unsubscribe = onStaffAuthChange((session, event) => {
      if (cancelled) return;
      if (event === 'PASSWORD_RECOVERY') {
        recoveryRef.current = true;
        setStatus('recovery');
        return;
      }
      if (session) loadProfile();
      else {
        setProfile(null);
        setStatus('signed_out');
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    await signOutStaff();
  };

  if (status === 'loading') return <div className="admin-auth-shell" />;
  if (status === 'signed_out') return <LoginScreen />;
  if (status === 'recovery') return <SetNewPasswordScreen onDone={handleRecoveryDone} />;
  if (status === 'unauthorized') return <UnauthorizedScreen onSignOut={handleSignOut} />;

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header-title">Mensa Staff</div>
        <div className="admin-header-user">
          <span>{profile.full_name || 'Staff'} · {ROLE_LABELS[profile.role]}</span>
          <button onClick={handleSignOut}>Sign out</button>
        </div>
      </header>
      <main className={profile.role === 'admin' ? 'admin-main admin-main--full' : 'admin-main'}>
        {profile.role === 'counter_staff' && <CounterStaffDashboard />}
        {profile.role === 'admin' && <AdminDashboard currentUserId={profile.id} />}
        {profile.role === 'kitchen_staff' && <KitchenStaffDashboard />}
      </main>
    </div>
  );
}
