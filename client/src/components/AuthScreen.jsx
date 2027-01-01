import { useState } from 'react';
import { ArrowRight, BadgeCheck, Building2, Eye, EyeOff, KeyRound, ShieldCheck, UsersRound } from 'lucide-react';
import { authApi } from '../services/auth.js';
import { currentLocation } from '../services/location.js';
import DevelopmentLocationSettings from './DevelopmentLocationSettings.jsx';

const inputClass = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300 dark:focus:ring-forest-300/10';
const newPasswordPattern = '(?=.*[A-Z])(?=.*[^A-Za-z0-9\\s]).{8,128}';

function Field({ label, ...props }) {
  return <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">{label}<input className={`${inputClass} mt-1.5`} {...props} /></label>;
}

function PasswordField({ label, showPassword, onToggle, ...inputProps }) {
  const id = inputProps.id ?? 'auth-password';

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</label>
      <div className="relative mt-1.5">
        <input {...inputProps} id={id} type={showPassword ? 'text' : 'password'} className={`${inputClass} pr-12`} />
        <button
          type="button"
          onClick={onToggle}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
          aria-controls={id}
          className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus-visible:ring-forest-300"
        >
          {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

function PendingNotice({ email, onBack }) {
  return (
    <section className="rounded-2xl border border-forest-200 bg-forest-50/70 p-5 dark:border-forest-300/20 dark:bg-forest-300/[0.06]" role="status">
      <span className="grid size-10 place-items-center rounded-xl bg-white text-forest-800 shadow-sm dark:bg-white/[0.06] dark:text-forest-200"><BadgeCheck size={19} /></span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-950 dark:text-white">Request received</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Your employee account for <strong>{email}</strong> is waiting for the proprietor to review it. You can sign in after approval.</p>
      <button type="button" onClick={onBack} className="mt-5 text-sm font-semibold text-forest-900 hover:underline dark:text-forest-200">Back to sign in</button>
    </section>
  );
}

export default function AuthScreen({ setupAvailable, officeName, onAuthenticated, locationNotice }) {
  const [mode, setMode] = useState(setupAvailable ? 'setup' : 'login');
  const [pendingEmail, setPendingEmail] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', emailOtp: '', phone: '', jobTitle: '', gender: '', dateOfBirth: '', password: '', confirmPassword: '', setupToken: '' });
  const [mfaChallenge, setMfaChallenge] = useState('');
  const [signupOtpRequested, setSignupOtpRequested] = useState(false);
  const [forgotOtpRequested, setForgotOtpRequested] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(locationNotice || '');
  const [loading, setLoading] = useState(false);
  const isSignup = mode === 'signup';
  const isSetup = mode === 'setup';
  const isForgot = mode === 'forgot';
  const isReset = isForgot && forgotOtpRequested;

  function setField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    if (name === 'email') {
      setSignupOtpRequested(false);
      setForgotOtpRequested(false);
      setForm((current) => ({ ...current, emailOtp: '' }));
      setNotice('');
    }
  }

  function changeMode(nextMode) {
    setError('');
    setNotice('');
    setPendingEmail('');
    setSignupOtpRequested(false);
    setForgotOtpRequested(false);
    setMfaChallenge('');
    setForm((current) => ({ ...current, emailOtp: '', password: '', confirmPassword: '' }));
    setShowPassword(false);
    setShowConfirmPassword(false);
    setMode(nextMode);
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isSetup) {
        await authApi.setupProprietor({
          setupToken: form.setupToken,
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
        });
        await finishSignIn();
      } else if (isForgot && !forgotOtpRequested) {
        const result = await authApi.forgotPassword({ email: form.email });
        setForgotOtpRequested(true);
        setNotice(result.message);
      } else if (isReset) {
        if (form.password !== form.confirmPassword) throw new Error('The passwords do not match.');
        const result = await authApi.resetPassword({ email: form.email, otp: form.emailOtp, password: form.password });
        setForm((current) => ({ ...current, emailOtp: '', password: '', confirmPassword: '' }));
        setNotice(result.message);
        setMode('login');
      } else if (isSignup) {
        if (!signupOtpRequested) {
          const result = await authApi.requestEmailOtp({ email: form.email, purpose: 'SIGNUP' });
          setSignupOtpRequested(true);
          setNotice(result.message);
        } else {
          await authApi.signup({
            firstName: form.firstName,
            lastName: form.lastName,
            email: form.email,
            emailOtp: form.emailOtp,
            phone: form.phone,
            jobTitle: form.jobTitle,
            gender: form.gender,
            dateOfBirth: form.dateOfBirth,
            password: form.password,
          });
          setPendingEmail(form.email.trim());
        }
      } else {
        const signIn = (location) => mfaChallenge
          ? authApi.verifyMfa(mfaChallenge, form.emailOtp, location)
          : authApi.login({ email: form.email, password: form.password, ...(location ? { location } : {}) });
        let result;
        try { result = await signIn(); }
        catch (error) {
          if (error.code !== 'LOCATION_REQUIRED') throw error;
          setNotice('Checking your location. This can take up to 20 seconds.');
          try { result = await signIn(await currentLocation()); }
          finally { setNotice(''); }
        }
        if (result.mfaRequired) {
          setMfaChallenge(result.challengeToken);
          setForm((current) => ({ ...current, emailOtp: '' }));
          setNotice('Enter the six-digit code from your authenticator app.');
          return;
        }
        await finishSignIn();
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function finishSignIn() {
    try {
      const { user } = await authApi.me();
      onAuthenticated(user);
    } catch (error) {
      if (error.status === 401) {
        throw new Error('Your browser could not save the sign-in session. Allow cookies for this site and try again.');
      }
      throw error;
    }
  }

  async function resendOtp() {
    setError('');
    setLoading(true);
    try {
      const result = isSignup
        ? await authApi.requestEmailOtp({ email: form.email, purpose: 'SIGNUP' })
        : await authApi.forgotPassword({ email: form.email });
      setNotice(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  const title = isSetup ? 'Set up your workspace' : isSignup ? signupOtpRequested ? 'Verify your email' : 'Request an employee account' : isForgot ? isReset ? 'Choose a new password' : 'Reset your password' : mfaChallenge ? 'Verify your identity' : 'Welcome back';
  const intro = isSetup
    ? 'Create the first proprietor account for your office.'
    : isSignup
      ? signupOtpRequested ? 'Enter the six-digit code sent to your email to submit your account request.' : 'Verify your email before sending an account request to the proprietor.'
      : isForgot ? isReset ? 'Enter the six-digit code sent to your email, then choose a new password.' : 'Enter your work email and we’ll send a reset code if an active account matches.'
          : mfaChallenge ? 'Enter the current code from your authenticator app, or an unused recovery code.' : 'Sign in to continue to your SCTC workspace.';

  return (
    <main className="app-shell auth-screen grid min-h-screen place-items-center px-4 py-10 text-slate-900 antialiased dark:text-slate-100 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_20px_80px_rgba(15,23,42,0.08)] dark:border-white/10 dark:bg-[#0b0d0c] dark:shadow-[0_28px_100px_rgba(0,0,0,0.55)] md:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative hidden overflow-hidden bg-[#0a0b0a] p-9 text-white md:flex md:flex-col md:justify-between lg:p-12">
          <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full border-[42px] border-white/[0.035]" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 size-80 rounded-full border border-copper-300/15" />
          <div className="relative flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-[14px] bg-forest-300 text-[#10221f]"><UsersRound size={20} strokeWidth={2.4} /></span>
            <span><span className="block text-lg font-bold tracking-tight">SCTC</span><span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">People, in sync</span></span>
          </div>
          <div className="relative py-12">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-forest-200"><ShieldCheck size={13} /> {isSetup ? 'Controlled first setup' : 'A calmer workday'}</p>
            <h1 className="mt-5 max-w-sm text-4xl font-semibold leading-[1.08] tracking-[-0.055em]">People operations, with room to breathe.</h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-white/55">A considered home for your team, everyday requests, and the decisions that keep work moving.</p>
          </div>
          <div className="relative flex items-center gap-2 text-xs text-white/45"><Building2 size={15} /> {officeName || 'SCTC'}</div>
        </aside>

        <section className="p-6 sm:p-9 lg:p-12">
          <div className="mb-8 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 md:hidden"><span className="grid size-8 place-items-center rounded-xl bg-forest-800 text-white"><UsersRound size={16} /></span> SCTC</div>
          <div key={pendingEmail ? 'pending' : mode} className={`auth-mode-enter ${isSignup || pendingEmail ? 'auth-mode-enter-forward' : 'auth-mode-enter-back'}`}>
          {pendingEmail ? <PendingNotice email={pendingEmail} onBack={() => changeMode('login')} /> : <>
            <div className="mb-7">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-forest-800 dark:text-forest-300">{isSetup ? 'First-time setup' : 'Secure workspace access'}</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-950 dark:text-white">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{intro}</p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              {mode === 'login' && <p className="rounded-xl border border-slate-200 p-3 text-xs leading-5 text-slate-600 dark:border-white/10 dark:text-slate-300">Staff sign-in requires a verified location at your assigned branch. Attendance starts automatically on a scheduled work day. SCTC retries brief GPS interruptions and checks you out when you leave the branch area.</p>}
              {isSetup && <div className="rounded-xl border border-copper-300/60 bg-copper-50/50 p-3.5 text-xs leading-5 text-slate-600 dark:border-copper-300/15 dark:bg-copper-300/[0.05] dark:text-slate-300"><div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-white"><KeyRound size={14} /> Setup key required</div><p className="mt-1.5">Copy <code className="rounded bg-black/[0.05] px-1 dark:bg-white/10">PROPRIETOR_SETUP_TOKEN</code> from your private <code className="rounded bg-black/[0.05] px-1 dark:bg-white/10">server/.env</code> file.</p></div>}
              {(isSetup || isSignup) && <div className="grid gap-3 sm:grid-cols-2"><Field label="First name" name="firstName" autoComplete="given-name" maxLength={80} value={form.firstName} onChange={setField} required /><Field label="Last name" name="lastName" autoComplete="family-name" maxLength={80} value={form.lastName} onChange={setField} required /></div>}
              {isSetup && <Field label="Proprietor setup key" name="setupToken" type="password" autoComplete="off" value={form.setupToken} onChange={setField} required />}
              {(isSetup || isSignup || isForgot || mode === 'login') && !mfaChallenge && <Field label="Work email" name="email" type="email" autoComplete="email" maxLength={320} value={form.email} onChange={setField} required />}
              {isSignup && <div className="grid gap-3 sm:grid-cols-2"><Field label="Job title (optional)" name="jobTitle" maxLength={100} value={form.jobTitle} onChange={setField} /><Field label="Phone (optional)" name="phone" type="tel" maxLength={32} autoComplete="tel" value={form.phone} onChange={setField} /></div>}
              {isSignup && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Gender<select className={`${inputClass} mt-1.5`} name="gender" value={form.gender} onChange={setField} required><option value="">Select gender</option><option value="WOMAN">Woman</option><option value="MAN">Man</option><option value="NON_BINARY">Non-binary</option><option value="SELF_DESCRIBED">Self-described</option><option value="PREFER_NOT_TO_SAY">Prefer not to say</option></select></label><Field label="Date of birth" name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth} onChange={setField} required /></div>}
              {(isSignup && signupOtpRequested || isReset) && <div><Field label="Six-digit email verification code" name="emailOtp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={form.emailOtp} onChange={setField} required /><button type="button" disabled={loading} onClick={resendOtp} className="mt-2 text-xs font-semibold text-forest-900 hover:underline disabled:opacity-50 dark:text-forest-200">Resend verification code</button></div>}
              {mfaChallenge && <Field label="Authenticator or recovery code" name="emailOtp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={16} value={form.emailOtp} onChange={setField} required />}
              {(!isForgot || isReset) && (isSetup || isSignup || isReset || (mode === 'login' && !mfaChallenge)) && <PasswordField label={isReset ? 'New password' : 'Password'} id="auth-password" name="password" autoComplete={isSignup || isSetup || isReset ? 'new-password' : 'current-password'} minLength={8} maxLength={128} pattern={isSignup || isSetup || isReset ? newPasswordPattern : undefined} title={isSignup || isSetup || isReset ? 'Use at least 8 characters, including one uppercase letter and one special character.' : undefined} value={form.password} onChange={setField} required showPassword={showPassword} onToggle={() => setShowPassword((visible) => !visible)} />}
              {isReset && <PasswordField label="Confirm new password" id="auth-password-confirm" name="confirmPassword" autoComplete="new-password" minLength={8} maxLength={128} pattern={newPasswordPattern} title="Use at least 8 characters, including one uppercase letter and one special character." value={form.confirmPassword} onChange={setField} required showPassword={showConfirmPassword} onToggle={() => setShowConfirmPassword((visible) => !visible)} />}
              {(isSignup || isSetup || isReset) && <p className="-mt-2 text-[11px] leading-5 text-slate-500 dark:text-slate-400">Use at least 8 characters, including one uppercase letter and one special character. Your password is securely hashed before it is stored.</p>}
              {mode === 'login' && <div className="-mt-2 flex justify-end"><button type="button" onClick={() => changeMode('forgot')} className="text-xs font-semibold text-forest-900 hover:underline dark:text-forest-200">Forgot password?</button></div>}
              {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-5 text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
              {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-5 text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}
              <button type="submit" disabled={loading} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest-900 px-4 text-sm font-semibold text-white shadow-md shadow-forest-900/15 transition hover:bg-forest-950 disabled:cursor-wait disabled:opacity-60 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200">{loading ? 'Please wait…' : isSetup ? 'Create proprietor account' : isSignup ? signupOtpRequested ? 'Verify email & send request' : 'Send verification code' : isForgot ? isReset ? 'Save new password' : 'Send reset code' : mfaChallenge ? 'Verify and sign in' : 'Sign in'} <ArrowRight size={15} /></button>
            </form>
            {mode === 'login' && <div className="mt-4"><DevelopmentLocationSettings /></div>}

            {(isForgot || isReset) && <div className="mt-6 border-t border-slate-100 pt-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400"><button type="button" onClick={() => changeMode('login')} className="font-semibold text-forest-900 hover:underline dark:text-forest-200">Back to sign in</button></div>}
            {!isSetup && !isForgot && !isReset && <div className="mt-6 border-t border-slate-100 pt-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">{isSignup ? 'Already approved?' : 'New to this workspace?'} <button type="button" onClick={() => changeMode(isSignup ? 'login' : 'signup')} className="font-semibold text-forest-900 hover:underline dark:text-forest-200">{isSignup ? 'Sign in' : 'Request an account'}</button></div>}
          </>}
          </div>
        </section>
      </div>
    </main>
  );
}
