import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Logo } from '../components/common/Logo';
import { AuthShowcase } from '../components/common/AuthShowcase';
import { useAuth } from '../context/AuthContext';
import {
  IconActivity,
  IconAlertCircle,
  IconArrowRight,
  IconEye,
  IconEyeOff,
  IconLockKeyhole,
  IconMail,
  IconShieldCheck,
} from '../icons';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const { login, user, homePath, error: authError } = useAuth();
  const reduceMotion = useReducedMotion();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Redirect authenticated users to their workspace: Company Admins to the
  // Admin console, managers and employees to their own workspace. Based on
  // the server's /auth/me answer, not on anything stored in the browser.
  useEffect(() => {
    if (user) {
      navigate(homePath, { replace: true });
    }
  }, [user, homePath, navigate]);

  // Explain why the user is here after their session ran out.
  useEffect(() => {
    if (!user && authError) {
      setErrorMessage(authError);
    }
  }, [user, authError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter your email address and password.');
      return;
    }

    setIsSubmitting(true);

    try {
      await login(email.trim(), password);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Invalid email or password. Please check your credentials.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass = 'ui-input h-11 px-3.5';
  const labelClass = 'ui-label mb-1.5';

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--ui-canvas)] px-4 py-8 text-[var(--ui-text)] sm:px-6 lg:py-10">
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="grid w-full max-w-7xl items-start gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]"
      >
        <AuthShowcase mode="signin" />

        <section className="mx-auto w-full max-w-xl">
          <div className="mb-6 text-center lg:hidden">
            <Link
              to="/"
              aria-label="WorkPilot AI home"
              className="mb-4 inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)]"
            >
              <Logo size="md" />
            </Link>

            <h1 className="text-2xl font-medium tracking-tight text-[var(--ui-text)] sm:text-3xl">
              Sign in to your workspace
            </h1>

            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[var(--ui-muted)]">
              Access your projects, team updates, and risk intelligence.
            </p>
          </div>

          <div className="mb-5 hidden lg:block">
            <p className="font-mono text-xs font-medium text-[var(--ui-accent)]">
              Workspace access
            </p>
            <h1 className="mt-1.5 text-3xl font-medium tracking-tight text-[var(--ui-text)]">
              Sign in to your workspace
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ui-muted)]">
              Continue with your WorkPilot account
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] shadow-[var(--shadow-card)]">
            <div className="p-6 sm:p-8">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] text-[var(--ui-muted)]">
                  <IconLockKeyhole className="h-4 w-4" strokeWidth={1.75} />
                </div>

                <div>
                  <h2 className="text-base font-medium text-[var(--ui-text)]">
                    Account credentials
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ui-muted)]">
                    Enter your work email and password
                  </p>
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] p-3.5 text-sm text-[var(--ui-danger)]"
                >
                  <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="loginEmail" className={labelClass}>
                    Work email
                  </label>

                  <div className="relative">
                    <IconMail
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-subtle)]"
                      strokeWidth={1.75}
                    />

                    <input
                      id="loginEmail"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={`${inputClass} pl-10`}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <label htmlFor="loginPassword" className={`${labelClass} mb-0`}>
                      Password
                    </label>

                    <Link
                      to="/forgot-password"
                      className="text-xs font-medium text-[var(--ui-accent)] transition-colors hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>

                  <div className="relative">
                    <IconLockKeyhole
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-subtle)]"
                      strokeWidth={1.75}
                    />

                    <input
                      id="loginPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`${inputClass} pl-10 pr-12`}
                    />

                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--ui-subtle)] transition-colors hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"
                    >
                      {showPassword ? (
                        <IconEyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <IconEye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center pt-1">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--ui-muted)]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 cursor-pointer rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent-strong)]"
                    />
                    Remember me for 30 days
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="ui-btn-primary h-11 w-full px-4 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>
                    {isSubmitting ? 'Signing in...' : 'Sign in to workspace'}
                  </span>

                  {!isSubmitting && <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />}
                </button>
              </form>

              <div className="my-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-[var(--ui-border)]" />
                <span className="text-xs text-[var(--ui-subtle)]">
                  New to WorkPilot?
                </span>
                <div className="h-px flex-1 bg-[var(--ui-border)]" />
              </div>

              <Link
                to="/signup"
                className="ui-btn-secondary h-11 w-full px-4"
              >
                Create an account
                <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[var(--ui-subtle)]">
            <span className="inline-flex items-center gap-1.5">
              <IconShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              Role-aware access
            </span>

            <span className="inline-flex items-center gap-1.5">
              <IconActivity className="h-3.5 w-3.5" strokeWidth={1.75} />
              Human-controlled decisions
            </span>
          </div>

          <div className="mt-4 text-center">
            <Link
              to="/"
              className="text-xs text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
            >
              Back to home
            </Link>
          </div>
        </section>
      </motion.div>
    </div>
  );
};

export default Login;
