import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Logo, LogoFull } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { PasswordField } from '@/components/ui/PasswordField';
import { ArrowLeft, Mail, User, Chrome, CheckCircle2, Cloud, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/auth/AuthProvider';

type Role = 'student' | 'teacher';

export function AuthPage() {
  const [params] = useSearchParams();
  const { session } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>(
    params.get('mode') === 'signup' ? 'signup' : params.get('mode') === 'recover' ? 'recover' : 'login',
  );
  // Teacher onboarding is intentionally unlisted. Authorized staff use a private
  // invitation URL with `?mode=signup&role=teacher`; the approved email and
  // Supabase policies remain the real access control.
  const [role] = useState<Role>(params.get('role') === 'teacher' ? 'teacher' : 'student');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState(params.get('email') ?? '');
  const [recoveryOtp, setRecoveryOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'verify' | 'password'>('request');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // If already signed in, redirect to the right dashboard
  if (session) {
    // role is resolved async via profile; defer redirect to App route guard
  }

  const friendlyError = (msg: string) => {
    if (/already.*registered|already.*in use/i.test(msg)) return 'An account with this email already exists. Try logging in.';
    if (/invalid.*credentials|invalid.*login/i.test(msg)) return 'Email or password is incorrect.';
    if (/rate limit|over.*request/i.test(msg)) return 'Too many attempts. Please wait a moment and try again.';
    if (/teacher invitation|approved teacher email/i.test(msg)) return 'This email is not approved for teacher access.';
    if (role === 'teacher' && /database error saving new user/i.test(msg)) return 'This email is not approved for teacher access.';
    return msg;
  };

  const startRecovery = async () => {
    const targetEmail = recoveryEmail.trim().toLowerCase();
    if (!targetEmail) {
      setError('Enter the email address linked to your OFS Pad account.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/auth?mode=recover`,
      });
      if (err) throw err;
      setRecoveryEmail(targetEmail);
      setRecoveryStep('verify');
      setNotice('We sent a one-time verification code to your email. Enter it here to continue.');
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Unable to send the recovery code. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const verifyRecoveryCode = async () => {
    if (!/^\d{8}$/.test(recoveryOtp.trim())) {
      setError('Enter the 8-digit code from your email.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email: recoveryEmail.trim().toLowerCase(),
        token: recoveryOtp.trim(),
        type: 'recovery',
      });
      if (err) throw err;
      setRecoveryStep('password');
      setNotice('Code verified. Create a new password for your account.');
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'That code is invalid or expired.'));
    } finally {
      setBusy(false);
    }
  };

  const saveNewPassword = async () => {
    if (newPassword.length < 8) {
      setError('Use at least 8 characters for your new password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The password and confirmation do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: err } = await supabase.auth.updateUser({ password: newPassword });
      if (err) throw err;
      await supabase.auth.signOut();
      setMode('login');
      setRecoveryStep('request');
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated. You can now log in with your new password.');
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Unable to update the password. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signup') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setBusy(false);
          return;
        }
        if (password.length < 8) {
          setError('Use at least 8 characters for your password.');
          setBusy(false);
          return;
        }
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName.trim(), role } },
        });
        if (err) throw err;
        if (!data.session) {
          setBusy(false);
          setNotice('Account created. Check your email to confirm your account, then return here to log in.');
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Something went wrong. Please try again.'));
      setBusy(false);
    }
  };

  const continueWithGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      const redirectUrl = new URL('/auth', window.location.origin);
      redirectUrl.searchParams.set('oauth', 'callback');
      if (mode === 'signup') redirectUrl.searchParams.set('mode', 'signup');
      if (role === 'teacher') redirectUrl.searchParams.set('role', 'teacher');

      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl.toString(),
          queryParams: { access_type: 'offline', prompt: 'select_account' },
        },
      });
      if (err) throw err;
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Google sign-in is unavailable right now.'));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper dark:bg-ink-900 flex flex-col">
      <div className="px-5 sm:px-8 py-4 lg:py-3 max-w-6xl mx-auto w-full flex items-center justify-between">
        <Logo />
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-400 hover:text-ink-600 dark:text-ink-200 dark:hover:text-white">
          <ArrowLeft size={16} /> Back
        </Link>
      </div>

      <main className="flex-1 px-5 py-8 sm:px-8 sm:py-12 lg:py-6">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(420px,480px)] lg:gap-16">
          <section className="hidden lg:block">
            <span className="inline-flex items-center gap-2 rounded-full bg-leaf-50 dark:bg-leaf-700/30 px-3 py-1 text-xs font-semibold text-leaf-700 dark:text-leaf-100">
              <span className="h-2 w-2 rounded-full bg-leaf-500" /> Calm, focused schoolwork
            </span>
            <h1 className="mt-6 max-w-xl font-heading text-5xl font-extrabold leading-[1.08] tracking-tight text-ink-600 dark:text-white">
              Carry knowledge,<br />not notebooks.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink-400 dark:text-ink-200">
              Classes, cloud notebooks, assignments and doubts — organised in one secure place for your school day.
            </p>
            <div className="mt-8 grid max-w-lg gap-3 sm:grid-cols-3">
              <AuthBenefit icon={<Cloud size={18} />} label="Cloud notebooks" />
              <AuthBenefit icon={<CheckCircle2 size={18} />} label="Clear deadlines" />
              <AuthBenefit icon={<ShieldCheck size={18} />} label="Role-based access" />
            </div>
          </section>

          <section className="w-full rounded-3xl border border-ink-100 bg-white p-6 shadow-card dark:border-ink-700 dark:bg-ink-800 sm:p-8 lg:p-5">
            <div className="text-center mb-7 lg:mb-4">
            <LogoFull className="w-20 h-20 mx-auto mb-4 lg:w-16 lg:h-16 lg:mb-3" />
            <h1 className="font-heading font-extrabold text-2xl text-ink-600 dark:text-white">
              {mode === 'login' ? 'Welcome back' : mode === 'recover' ? 'Reset your password' : 'Create your account'}
            </h1>
            <p className="text-sm text-ink-400 dark:text-ink-200 mt-1">
              {mode === 'login' ? 'Log in to your OFS Pad' : mode === 'recover' ? 'Verify your email before choosing a new password' : 'Join OFS Pad in a minute'}
            </p>
          </div>

          {mode === 'recover' ? (
            <div className="space-y-4">
              {recoveryStep === 'request' && (
                <>
                  <Field
                    icon={<Mail size={18} />}
                    label="Account email"
                    placeholder="you@school.edu"
                    type="email"
                    value={recoveryEmail}
                    onChange={setRecoveryEmail}
                    required
                  />
                  <Button type="button" size="lg" fullWidth disabled={busy} onClick={() => void startRecovery()}>
                    {busy ? 'Sending code…' : 'Send verification code'}
                  </Button>
                </>
              )}
              {recoveryStep === 'verify' && (
                <>
                  <p className="text-sm text-ink-400 dark:text-ink-200">Enter the 8-digit code sent to <strong>{recoveryEmail}</strong>.</p>
                  <Field
                    icon={<ShieldCheck size={18} />}
                    label="Email verification code"
                    placeholder="12345678"
                    type="text"
                    value={recoveryOtp}
                    onChange={setRecoveryOtp}
                    inputMode="numeric"
                    maxLength={8}
                    required
                  />
                  <Button type="button" size="lg" fullWidth disabled={busy} onClick={() => void verifyRecoveryCode()}>
                    {busy ? 'Checking code…' : 'Verify code'}
                  </Button>
                  <button type="button" className="w-full text-sm font-semibold text-ink-400 hover:text-ink-600 dark:text-ink-200 dark:hover:text-white" onClick={() => void startRecovery()} disabled={busy}>
                    Resend code
                  </button>
                </>
              )}
              {recoveryStep === 'password' && (
                <>
                  <PasswordField label="New password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" hint="Use at least 8 characters." />
                  <PasswordField label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
                  <Button type="button" size="lg" fullWidth disabled={busy} onClick={() => void saveNewPassword()}>
                    {busy ? 'Updating password…' : 'Create new password'}
                  </Button>
                </>
              )}
              {error && <p className="text-sm text-clay-600 dark:text-clay-100 bg-clay-50 dark:bg-clay-500/20 rounded-lg px-3 py-2">{error}</p>}
              {notice && <p className="text-sm text-leaf-700 dark:text-leaf-100 bg-leaf-50 dark:bg-ink-700/60 rounded-lg px-3 py-2">{notice}</p>}
              <button type="button" className="w-full text-sm font-semibold text-ink-400 hover:text-ink-600 dark:text-ink-200 dark:hover:text-white" onClick={() => { setMode('login'); setRecoveryStep('request'); setError(null); setNotice(null); }}>
                Back to log in
              </button>
            </div>
          ) : (
            <>
              {/* Mode tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-ink-100/70 dark:bg-ink-800 rounded-xl mb-6 lg:mb-4">
                {(['login', 'signup'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => { setMode(m); setError(null); setNotice(null); }} className={`h-11 lg:h-10 rounded-lg font-heading font-semibold text-sm transition-colors ${mode === m ? 'bg-white dark:bg-ink-700 text-ink-600 dark:text-white shadow-sm' : 'text-ink-400 dark:text-ink-200'}`}>
                    {m === 'login' ? 'Log in' : 'Sign up'}
                  </button>
                ))}
              </div>
              <form onSubmit={submit} className="space-y-4 lg:space-y-3">
                {mode === 'signup' && <Field icon={<User size={18} />} label="Full name" placeholder="Aarav Sharma" type="text" value={fullName} onChange={setFullName} required />}
                <Field icon={<Mail size={18} />} label="Email" placeholder="you@school.edu" type="email" value={email} onChange={setEmail} required />
                <PasswordField label="Password" value={password} onChange={setPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} hint={mode === 'signup' ? 'Use at least 8 characters. Tap the eye to check what you typed.' : undefined} />
                {error && <p className="text-sm text-clay-600 dark:text-clay-100 bg-clay-50 dark:bg-clay-500/20 rounded-lg px-3 py-2">{error}</p>}
                {notice && <p className="text-sm text-leaf-700 dark:text-leaf-100 bg-leaf-50 dark:bg-ink-700/60 rounded-lg px-3 py-2">{notice}</p>}
                <Button type="submit" size="lg" fullWidth disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</Button>
              </form>
              {mode === 'login' && <button type="button" className="mt-3 w-full text-sm font-semibold text-ink-400 hover:text-ink-600 dark:text-ink-200 dark:hover:text-white" onClick={() => { setMode('recover'); setError(null); setNotice(null); }}>Forgot password?</button>}
              <div className="flex items-center gap-3 my-5 lg:my-4"><span className="h-px flex-1 bg-ink-100 dark:bg-ink-700" /><span className="text-xs text-ink-300 dark:text-ink-300">or</span><span className="h-px flex-1 bg-ink-100 dark:bg-ink-700" /></div>
              <Button type="button" variant="outline" size="lg" fullWidth disabled={busy} onClick={() => void continueWithGoogle()}><Chrome size={18} /> Continue with Google</Button>
            </>
          )}

          <p className="text-center text-xs text-ink-300 dark:text-ink-300 mt-5 lg:mt-4">
            {mode === 'login'
              ? 'New here? Switch to Sign up to create an account.'
              : 'Already have an account? Switch to Log in.'}
          </p>
            <p className="text-center text-xs text-ink-300 dark:text-ink-300 mt-3 lg:mt-2">
              By continuing, you acknowledge the <Link to="/privacy" className="underline hover:text-ink-600 dark:hover:text-white">Privacy Policy</Link> and <Link to="/terms" className="underline hover:text-ink-600 dark:hover:text-white">Terms &amp; Conditions</Link>.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

function AuthBenefit({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-ink-100 bg-white/70 px-3 py-3 text-xs font-semibold text-ink-500 dark:border-ink-700 dark:bg-ink-800/70 dark:text-ink-100">
      <span className="text-leaf-600 dark:text-leaf-100">{icon}</span>
      <span>{label}</span>
    </div>
  );
}

function Field({
  icon,
  label,
  type,
  placeholder,
  value,
  onChange,
  required,
  inputMode,
  maxLength,
}: {
  icon: React.ReactNode;
  label: string;
  type: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-ink-500 dark:text-ink-100 mb-1.5">{label}</span>
      <span className="relative block">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300 dark:text-ink-300">{icon}</span>
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          inputMode={inputMode}
          maxLength={maxLength}
          className="w-full h-12 lg:h-11 pl-11 pr-4 rounded-xl bg-white dark:bg-ink-800 border border-ink-100 dark:border-ink-700 text-ink-600 dark:text-white placeholder:text-ink-300 focus:outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100 dark:focus:ring-ink-700 transition-colors"
        />
      </span>
    </label>
  );
}

export default AuthPage;
