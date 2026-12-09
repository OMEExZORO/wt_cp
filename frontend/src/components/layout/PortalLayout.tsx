import { Suspense, useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { authApi } from '../../api/auth'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { AlertBanners } from '../../features/alerts/AlertBanners'
import { logout, selectAuth } from '../../features/auth/authSlice'
import { AREA_ROLES, ROLE_LABEL } from '../../lib/roles'
import type { Role } from '../../types/auth'
import { ErrorBoundary } from '../ErrorBoundary'
import { CloseIcon, MenuIcon } from '../icons/Icons'
import { PageLoader } from '../PageLoader'
import { SiteFooter } from './SiteFooter'

const AREA_LINKS: { to: string; label: string }[] = [
  { to: '/portal/patient', label: 'Patient dashboard' },
  { to: '/portal/doctor', label: 'Doctor dashboard' },
  { to: '/portal/reception', label: 'Reception dashboard' },
  { to: '/portal/admin', label: 'Admin dashboard' },
  { to: '/portal/referrer', label: 'Referrer dashboard' },
]

const REPORT_LINKS: { to: string; label: string; roles: Role[] }[] = [
  { to: '/portal/patient/reports', label: 'My reports', roles: ['patient'] },
  { to: '/portal/doctor/reports', label: 'Reports', roles: ['doctor', 'admin'] },
  { to: '/portal/doctor/referrals', label: 'Referrals', roles: ['doctor', 'admin'] },
  { to: '/portal/reception/reports', label: 'Reports', roles: ['receptionist'] },
  { to: '/portal/reception/referrals', label: 'Referrals', roles: ['receptionist'] },
]

const ADMIN_LINKS: { to: string; label: string }[] = [
  { to: '/portal/admin/users', label: 'Users' },
  { to: '/portal/admin/branches', label: 'Branches' },
  { to: '/portal/admin/catalog', label: 'Scans and checklists' },
  { to: '/portal/admin/slots', label: 'Slots' },
  { to: '/portal/admin/settings', label: 'Site settings' },
  { to: '/portal/admin/faqs', label: 'FAQs' },
  { to: '/portal/admin/doctor', label: 'Doctor profile' },
  { to: '/portal/admin/reviews', label: 'Reviews' },
  { to: '/portal/admin/audit-log', label: 'Audit log' },
]

function VerifyEmailBanner() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const resend = async () => {
    setState('sending')
    try {
      await authApi.resendVerification()
      setState('sent')
    } catch {
      setState('error')
    }
  }
  return (
    <div className="alert alert--info" role="status">
      Please verify your email address. We sent you a link when you registered.{' '}
      {state === 'sent' ? (
        <strong>A new link is on its way.</strong>
      ) : (
        <button type="button" className="link-button" onClick={() => void resend()} disabled={state === 'sending'}>
          {state === 'error' ? 'Could not send. Try again' : 'Send a new link'}
        </button>
      )}
    </div>
  )
}

export function PortalLayout() {
  const { status, user } = useAppSelector(selectAuth)
  const dispatch = useAppDispatch()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    navRef.current?.querySelector<HTMLElement>('a[href]')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  if (status === 'idle' || status === 'loading') {
    return <PageLoader label="Checking your session…" />
  }
  if (user === null) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  const links = AREA_LINKS.filter((link) => AREA_ROLES[link.to]?.includes(user.role))
  const reportLinks = REPORT_LINKS.filter((link) => link.roles.includes(user.role))

  return (
    <div className="portal">
      <header className="portal__header">
        <div className="container portal__header-inner">
          <button
            type="button"
            ref={toggleRef}
            className="icon-btn portal__toggle"
            aria-expanded={menuOpen}
            aria-controls="portal-nav"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
          <NavLink to="/" className="site-header__brand portal__brand">
            Meghnad Diagnostic Centre
          </NavLink>
          <div className="portal__user">
            <span className="portal__user-name">{user.full_name}</span>
            <span className="badge">{ROLE_LABEL[user.role]}</span>
            <button type="button" className="btn btn--ghost" onClick={() => void dispatch(logout())}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <div className="container portal__body">
        {menuOpen ? <button type="button" className="portal__scrim" aria-label="Close menu" tabIndex={-1} onClick={() => setMenuOpen(false)} /> : null}
        <nav id="portal-nav" ref={navRef} aria-label="Portal" className={`portal__nav${menuOpen ? ' portal__nav--open' : ''}`}>
          <p className="portal__nav-who">
            {user.full_name}
            <span>{ROLE_LABEL[user.role]}</span>
          </p>
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end>
              {link.label}
            </NavLink>
          ))}
          {reportLinks.map((link) => (
            <NavLink key={link.to} to={link.to}>
              {link.label}
            </NavLink>
          ))}
          <NavLink to="/portal/account">My account</NavLink>
          {user.role === 'admin' ? (
            <>
              <p className="portal__nav-heading">Manage</p>
              {ADMIN_LINKS.map((link) => (
                <NavLink key={link.to} to={link.to}>
                  {link.label}
                </NavLink>
              ))}
            </>
          ) : null}
          <button type="button" className="portal__nav-signout" onClick={() => void dispatch(logout())}>
            Sign out
          </button>
        </nav>
        <main id="main" className="portal__main">
          <AlertBanners />
          {!user.email_verified && !user.verification_paused ? <VerifyEmailBanner /> : null}
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <SiteFooter />
    </div>
  )
}
