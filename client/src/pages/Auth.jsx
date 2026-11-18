import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, KeyRound, Scale } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import * as authApi from '../api/auth';
import Button from '../components/Button';
import FormField from '../components/FormField';

function roleToDashboard(role) {
  if (!role) return '/dashboard/client';
  const r = role.toLowerCase();
  if (r === 'admin') return '/dashboard/admin';
  if (r === 'law_student' || r === 'student') return '/dashboard/student';
  return '/dashboard/client';
}

export default function Auth({ isSection = false }) {
  const { login, signup } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [resetTokenParam] = useState(()=>new URLSearchParams(location.hash.slice(1)).get('resetToken')||searchParams.get('resetToken')||searchParams.get('token'));

  // Detect which tab to start on based on URL (/login → 'login', resetToken → 'reset', else 'signup')
  const [tab, setTab] = useState(() => {
    if (resetTokenParam) return 'reset';
    return location.pathname === '/login' ? 'login' : 'signup';
  });

  // Shared error / success / loading state
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState(() => searchParams.get('passwordUpdated') === '1' ? 'Password updated. Sign in again with your new password.' : location.state?.notice || '');
  const [submitting, setSubmitting] = useState(false);
  const [devResetLink, setDevResetLink] = useState('');

  // Signup fields
  const [signupValues, setSignupValues] = useState({ fullName: '', email: '', password: '', role: 'CLIENT' });
  // Login fields
  const [loginValues, setLoginValues] = useState({ email: '', password: '' });
  // Forgot / Reset password fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (resetTokenParam) {
      window.history.replaceState(window.history.state,'',location.pathname);
    }
  }, [resetTokenParam,location.pathname]);

  function updateSignup(e) {
    setSignupValues((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }
  function updateLogin(e) {
    setLoginValues((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  function switchTab(next) {
    setTab(next);
    setError('');
    setSuccessMsg('');
    setDevResetLink('');
    if (!isSection) {
      if (next === 'login') window.history.replaceState({}, '', '/login');
      else if (next === 'signup') window.history.replaceState({}, '', '/signup');
    }
  }

  async function handleSignup(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await signup(signupValues);
      const dest = location.state?.from || roleToDashboard(user?.role);
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'We could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(loginValues);
      const dest = location.state?.from || roleToDashboard(user?.role);
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'We could not sign you in. Check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword({ email: forgotEmail });
      setSuccessMsg(res.message || 'Password reset instructions have been generated.');
      if (res.devResetToken) {
        setDevResetLink(`/auth?resetToken=${res.devResetToken}`);
      }
    } catch (err) {
      setError(err.message || 'Could not request password reset. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (newPassword.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authApi.resetPassword({ token: resetTokenParam, newPassword });
      setSuccessMsg(res.message || 'Password updated successfully!');
      setTimeout(() => {
        switchTab('login');
      }, 2000);
    } catch (err) {
      setError(err.message || 'Failed to update password. Reset link may have expired.');
    } finally {
      setSubmitting(false);
    }
  }

  const sidebarCopy =
    tab === 'login'
      ? { heading: 'A little more clarity for the work you do.', sub: 'Your agreements, drafts, and next steps — together in one calm workspace.' }
      : tab === 'forgot' || tab === 'reset'
      ? { heading: 'Secure account recovery.', sub: 'Reset your password safely and regain access to your documents.' }
      : { heading: 'Start with the details that matter.', sub: 'A guided way to begin an agreement and make it your own.' };

  const Container = isSection ? 'section' : 'main';

  return (
    <Container id="auth" className={`scroll-mt-24 px-5 py-14 sm:px-8 sm:py-20 ${isSection ? '' : 'min-h-[65vh]'}`}>
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[24px] border border-[#e6e7df] bg-white shadow-[0_24px_70px_-48px_rgba(35,47,37,0.35)] dark:border-[#303a31] dark:bg-[#1b231c] md:grid-cols-[0.86fr_1.14fr]">

        {/* ── Left panel ── */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#263d2c] p-10 text-white md:flex">
          <div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10"><Scale size={19} /></span>
            <p className="mt-12 font-serif text-3xl leading-tight">{sidebarCopy.heading}</p>
            <p className="mt-4 max-w-xs text-sm leading-6 text-white/70">{sidebarCopy.sub}</p>
          </div>
          <p className="text-[10px] text-white/55">SaralDocs</p>
          <span aria-hidden="true" className="absolute -bottom-24 -right-20 h-64 w-64 rounded-full border border-white/10" />
          <span aria-hidden="true" className="absolute -bottom-12 -right-8 h-40 w-40 rounded-full border border-white/10" />
        </aside>

        {/* ── Right panel ── */}
        <div className="p-6 sm:p-10 md:p-12">
          <div className="mx-auto max-w-sm">

            {/* Mobile logo */}
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#edf3ec] text-[#45674c] dark:bg-[#2b3c2e] dark:text-[#b2d0b6] md:hidden"><Scale size={18} /></span>

            {/* Tab switcher (only when in signup/login mode) */}
            {['signup', 'login'].includes(tab) && (
              <div className="mt-6 flex gap-1 rounded-xl border border-[#e6e7df] bg-[#f5f6f1] p-1 dark:border-[#303a31] dark:bg-[#1a221b]">
                {['signup', 'login'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => switchTab(t)}
                    className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-all duration-200 ${
                      tab === t
                        ? 'bg-white text-[#29332a] shadow-sm dark:bg-[#243027] dark:text-[#e8ece6]'
                        : 'text-[#778075] hover:text-[#465147] dark:text-[#9ca69c] dark:hover:text-[#d4dbd2]'
                    }`}
                  >
                    {t === 'signup' ? 'Create account' : 'Sign in'}
                  </button>
                ))}
              </div>
            )}

            {/* ── Sign Up form ── */}
            {tab === 'signup' && (
              <>
                <h1 className="mt-6 font-serif text-2xl tracking-tight text-[#29332a] dark:text-[#e8ece6]">Create your account</h1>

                <form className="mt-6 space-y-4" onSubmit={handleSignup}>
                  <FormField label="Full name" htmlFor="signup-name" required>
                    <input id="signup-name" name="fullName" type="text" autoComplete="name" required value={signupValues.fullName} onChange={updateSignup} placeholder="Your full name" className="form-control" />
                  </FormField>
                  <FormField label="Email address" htmlFor="signup-email" required>
                    <input id="signup-email" name="email" type="email" autoComplete="email" required value={signupValues.email} onChange={updateSignup} placeholder="you@example.com" className="form-control" />
                  </FormField>
                  <FormField label="Password" htmlFor="signup-password" required hint="Choose a password you do not use elsewhere.">
                    <input id="signup-password" name="password" type="password" autoComplete="new-password" required value={signupValues.password} onChange={updateSignup} placeholder="Create a password" className="form-control" />
                  </FormField>

                  {error && <p className="rounded-lg border border-[#ead5cf] bg-[#fbf2ef] p-3 text-xs leading-5 text-[#8d4e3e] dark:border-[#68463d] dark:bg-[#30221f] dark:text-[#e3a18d]" role="alert">{error}</p>}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Creating account…' : 'Create account'} <ArrowRight size={15} />
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-[#778075] dark:text-[#aab3a9]">
                  Already have an account?{' '}
                  <button type="button" onClick={() => switchTab('login')} className="font-semibold text-[#45674c] hover:underline dark:text-[#a9c5a9]">Sign in</button>
                </p>
              </>
            )}

            {/* ── Sign In form ── */}
            {tab === 'login' && (
              <>
                <h1 className="mt-6 font-serif text-2xl tracking-tight text-[#29332a] dark:text-[#e8ece6]">Welcome Back</h1>
                <p className="mt-1 text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">Pick up where you left off.</p>

                {successMsg && <p role="status" className="mt-4 rounded-lg border border-[#dce8da] bg-[#f3f8f2] p-3 text-sm text-[#42694a] dark:border-[#354537] dark:bg-[#202820] dark:text-[#b4c8b1]">{successMsg}</p>}
                <form className="mt-6 space-y-4" onSubmit={handleLogin}>
                  <FormField label="Email address" htmlFor="login-email" required>
                    <input id="login-email" name="email" type="email" autoComplete="email" required value={loginValues.email} onChange={updateLogin} placeholder="you@example.com" className="form-control" />
                  </FormField>
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="login-password" className="text-xs font-semibold text-[#465147] dark:text-[#d4dbd2]">
                        Password <span className="text-[#8d4e3e]">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => switchTab('forgot')}
                        className="text-[11px] font-semibold text-[#55775d] hover:underline dark:text-[#a9c5a9]"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input id="login-password" name="password" type="password" autoComplete="current-password" required value={loginValues.password} onChange={updateLogin} placeholder="Enter your password" className="form-control mt-1.5" />
                  </div>

                  {error && <p className="rounded-lg border border-[#ead5cf] bg-[#fbf2ef] p-3 text-xs leading-5 text-[#8d4e3e] dark:border-[#68463d] dark:bg-[#30221f] dark:text-[#e3a18d]" role="alert">{error}</p>}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Signing in…' : 'Sign in'} <ArrowRight size={15} />
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-[#778075] dark:text-[#aab3a9]">
                  New to SaralDocs?{' '}
                  <button type="button" onClick={() => switchTab('signup')} className="font-semibold text-[#45674c] hover:underline dark:text-[#a9c5a9]">Create an account</button>
                </p>

                <p className="mt-6 border-t border-[#ecece6] pt-4 text-[10px] leading-5 text-[#92998f] dark:border-[#303a31] dark:text-[#899389]">
                  Disclaimer: By continuing, remember to review all legal documents carefully. SaralDocs is a drafting assistant, not professional legal advice.
                </p>
              </>
            )}

            {/* ── Forgot Password form ── */}
            {tab === 'forgot' && (
              <>
                <div className="mt-6 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf3ec] text-[#45674c] dark:bg-[#2b3c2e] dark:text-[#b2d0b6]"><KeyRound size={16} /></span>
                  <h1 className="font-serif text-2xl tracking-tight text-[#29332a] dark:text-[#e8ece6]">Reset Password</h1>
                </div>
                <p className="mt-1 text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">Enter your account email to receive a password reset link.</p>

                <form className="mt-6 space-y-4" onSubmit={handleForgotPassword}>
                  <FormField label="Email address" htmlFor="forgot-email" required>
                    <input id="forgot-email" name="forgotEmail" type="email" autoComplete="email" required value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} placeholder="you@example.com" className="form-control" />
                  </FormField>

                  {error && <p className="rounded-lg border border-[#ead5cf] bg-[#fbf2ef] p-3 text-xs leading-5 text-[#8d4e3e] dark:border-[#68463d] dark:bg-[#30221f] dark:text-[#e3a18d]" role="alert">{error}</p>}
                  {successMsg && (
                    <div className="rounded-lg border border-[#dce8da] bg-[#f3f8f2] p-3 text-xs leading-5 text-[#42694a] dark:border-[#354537] dark:bg-[#202820] dark:text-[#b4c8b1]">
                      <p>{successMsg}</p>
                      {devResetLink && (
                        <div className="mt-2.5 border-t border-[#cde0cb] pt-2 dark:border-[#303a31]">
                          <p className="font-semibold text-[11px] text-[#2f5536] dark:text-[#9bc29e]">Development Shortcut:</p>
                          <a href={devResetLink} className="mt-1 inline-flex items-center gap-1 font-semibold text-[11px] text-[#31583b] underline hover:text-[#1e3b26] dark:text-[#a8cba7]">
                            Click here to set your new password <ArrowRight size={12} />
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Sending link…' : 'Send reset link'} <ArrowRight size={15} />
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-[#778075] dark:text-[#aab3a9]">
                  Remembered your password?{' '}
                  <button type="button" onClick={() => switchTab('login')} className="font-semibold text-[#45674c] hover:underline dark:text-[#a9c5a9]">Return to sign in</button>
                </p>
              </>
            )}

            {/* ── Set New Password form ── */}
            {tab === 'reset' && (
              <>
                <div className="mt-6 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf3ec] text-[#45674c] dark:bg-[#2b3c2e] dark:text-[#b2d0b6]"><KeyRound size={16} /></span>
                  <h1 className="font-serif text-2xl tracking-tight text-[#29332a] dark:text-[#e8ece6]">Set New Password</h1>
                </div>
                <p className="mt-1 text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">Choose a strong, new password for your SaralDocs account.</p>

                <form className="mt-6 space-y-4" onSubmit={handleResetPassword}>
                  <FormField label="New password" htmlFor="new-password" required hint="At least 6 characters.">
                    <input id="new-password" name="newPassword" type="password" autoComplete="new-password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Enter new password" className="form-control" />
                  </FormField>
                  <FormField label="Confirm new password" htmlFor="confirm-password" required>
                    <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" className="form-control" />
                  </FormField>

                  {error && <p className="rounded-lg border border-[#ead5cf] bg-[#fbf2ef] p-3 text-xs leading-5 text-[#8d4e3e] dark:border-[#68463d] dark:bg-[#30221f] dark:text-[#e3a18d]" role="alert">{error}</p>}
                  {successMsg && (
                    <div className="flex items-center gap-2 rounded-lg border border-[#dce8da] bg-[#f3f8f2] p-3 text-xs leading-5 text-[#42694a] dark:border-[#354537] dark:bg-[#202820] dark:text-[#b4c8b1]">
                      <CheckCircle2 size={16} />
                      <p>{successMsg}</p>
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Updating password…' : 'Update password'} <ArrowRight size={15} />
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-[#778075] dark:text-[#aab3a9]">
                  <button type="button" onClick={() => switchTab('login')} className="font-semibold text-[#45674c] hover:underline dark:text-[#a9c5a9]">Back to sign in</button>
                </p>
              </>
            )}

          </div>
        </div>
      </div>
    </Container>
  );
}

