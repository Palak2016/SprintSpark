import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  IconActivity,
  IconArrowRight,
  IconChevronDown,
  IconLayoutDashboard,
  IconMenu,
  IconShieldCheck,
  IconX,
} from '../../icons';
import { Logo } from './Logo';
import { useAuth } from '../../context/AuthContext';

const navLinks = [
  { label: 'Features', href: '/#features' },
  { label: 'Platform', href: '/#preview' },
  { label: 'Security', href: '/#security' },
  { label: 'FAQ', href: '/#faq' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);

  const { user, isManager } = useAuth();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const workspacePath = isManager ? '/manager' : '/employee';

  const closeMenus = () => {
    setMobileOpen(false);
    setProductOpen(false);
  };

  const goToSection = (href: string) => {
    closeMenus();

    if (href.startsWith('/#')) {
      const id = href.slice(2);

      if (location.pathname === '/') {
        requestAnimationFrame(() => {
          document.getElementById(id)?.scrollIntoView({
            behavior: reduceMotion ? 'auto' : 'smooth',
            block: 'start',
          });
        });
      }
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[var(--ui-border)] bg-[var(--ui-canvas)]/92 backdrop-blur-md">
      <nav
        className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8"
        aria-label="Main navigation"
      >
        <Link
          to="/"
          onClick={closeMenus}
          aria-label="WorkPilot AI home"
          className="flex shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
        >
          <Logo size="sm" />
        </Link>

        <div className="hidden items-center gap-1 lg:flex">
          <div className="relative">
            <button
              type="button"
              onClick={() => setProductOpen(!productOpen)}
              aria-expanded={productOpen}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
            >
              Product
              <IconChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  productOpen ? 'rotate-180 text-[var(--ui-accent)]' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {productOpen && (
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: 4 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute left-0 top-full mt-2 w-72 overflow-hidden rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-2 shadow-[var(--shadow-popover)]"
                >
                  <p className="px-3 pb-1.5 pt-1 text-xs font-medium text-[var(--ui-subtle)]">
                    Platform modules
                  </p>

                  <Link
                    to="/#features"
                    onClick={() => goToSection('/#features')}
                    className="flex gap-3 rounded-lg p-2.5 transition-colors hover:bg-[var(--ui-surface-raised)]"
                  >
                    <span className="flex h-5 w-4 shrink-0 items-center text-[var(--ui-muted)]">
                      <IconLayoutDashboard className="h-4 w-4" strokeWidth={1.75} />
                    </span>

                    <span>
                      <span className="block text-sm font-medium text-[var(--ui-text)]">
                        Project workspace
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-[var(--ui-muted)]">
                        Tasks, progress and team coordination
                      </span>
                    </span>
                  </Link>

                  <Link
                    to="/#preview"
                    onClick={() => goToSection('/#preview')}
                    className="flex gap-3 rounded-lg p-2.5 transition-colors hover:bg-[var(--ui-surface-raised)]"
                  >
                    <span className="flex h-5 w-4 shrink-0 items-center text-[var(--ui-muted)]">
                      <IconActivity className="h-4 w-4" strokeWidth={1.75} />
                    </span>

                    <span>
                      <span className="block text-sm font-medium text-[var(--ui-text)]">
                        Risk intelligence
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-[var(--ui-muted)]">
                        Risk signals and recovery proposals
                      </span>
                    </span>
                  </Link>

                  <Link
                    to="/#security"
                    onClick={() => goToSection('/#security')}
                    className="flex gap-3 rounded-lg p-2.5 transition-colors hover:bg-[var(--ui-surface-raised)]"
                  >
                    <span className="flex h-5 w-4 shrink-0 items-center text-[var(--ui-muted)]">
                      <IconShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                    </span>

                    <span>
                      <span className="block text-sm font-medium text-[var(--ui-text)]">
                        Responsible AI
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-[var(--ui-muted)]">
                        Explainability and human oversight
                      </span>
                    </span>
                  </Link>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {navLinks.map((item) => (
            <a
              key={item.label}
              href={item.href}
              onClick={() => goToSection(item.href)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
            >
              {item.label}
            </a>
          ))}
        </div>

        <div className="hidden items-center gap-3 sm:flex">
          {user ? (
            <Link
              to={workspacePath}
              className="ui-btn-primary h-9 px-4"
            >
              Go to workspace
              <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
              >
                Log in
              </Link>

              <Link
                to="/signup"
                className="ui-btn-primary h-9 px-4"
              >
                Get started
                <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          title={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-surface-raised)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)] sm:hidden"
        >
          {mobileOpen ? (
            <IconX className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <IconMenu className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </nav>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="border-t border-[var(--ui-border)] bg-[var(--ui-surface)] sm:hidden"
          >
            <div className="mx-auto max-w-7xl px-5 py-4">
              <p className="mb-2 px-3 text-xs font-medium text-[var(--ui-subtle)]">
                Navigation
              </p>

              <Link
                to="/#features"
                onClick={() => goToSection('/#features')}
                className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-surface-raised)]"
              >
                Product features
                <IconArrowRight className="h-4 w-4 text-[var(--ui-subtle)]" strokeWidth={1.75} />
              </Link>

              {navLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => goToSection(item.href)}
                  className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]"
                >
                  {item.label}
                  <IconArrowRight className="h-4 w-4 text-[var(--ui-subtle)]" strokeWidth={1.75} />
                </a>
              ))}

              <div className="my-3 h-px bg-[var(--ui-border)]" />

              <div className={`grid gap-2.5 ${user ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {!user && (
                  <Link
                    to="/login"
                    onClick={closeMenus}
                    className="ui-btn-secondary h-10 px-4"
                  >
                    Log in
                  </Link>
                )}

                <Link
                  to={user ? workspacePath : '/signup'}
                  onClick={closeMenus}
                  className="ui-btn-primary h-10 px-4"
                >
                  {user ? 'Go to workspace' : 'Get started'}
                  <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export default Navbar;
