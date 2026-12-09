import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { authApi } from '../api/auth'
import { ApiError } from '../api/client'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { selectUser, sessionExpired } from '../features/auth/authSlice'
import { Dialog } from './Dialog'

export const IDLE_LIMIT_MS = 15 * 60_000
export const WARNING_MS = 60_000
const REFRESH_EVERY_MS = 5 * 60_000
const RECHECK_GAP_MS = 3_000
const ACTIVITY_KEY = 'dc_last_activity'
const HINT_KEY = 'dc_session_hint'
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'] as const

function readActivity(fallback: number): number {
  try {
    const value = Number(window.localStorage.getItem(ACTIVITY_KEY))
    return Number.isFinite(value) && value > 0 ? value : fallback
  } catch {
    return fallback
  }
}

function writeActivity(time: number): void {
  try {
    window.localStorage.setItem(ACTIVITY_KEY, String(time))
  } catch {
    return
  }
}

const historyIndex = (): number => {
  const state = window.history.state as { idx?: number } | null
  return typeof state?.idx === 'number' ? state.idx : 0
}

const staysSignedIn = (path: string): boolean => path.startsWith('/portal') || path.startsWith('/book')

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function SessionGuard() {
  const user = useAppSelector(selectUser)
  const dispatch = useAppDispatch()
  const location = useLocation()
  const signedIn = user !== null
  const lastActivity = useRef(Date.now())
  const lastRefresh = useRef(Date.now())
  const lastCheck = useRef(0)
  const [remaining, setRemaining] = useState(IDLE_LIMIT_MS)
  const knownIndex = useRef(historyIndex())
  const [leaving, setLeaving] = useState<number | null>(null)

  useEffect(() => {
    if (leaving === null) {
      knownIndex.current = historyIndex()
    }
  }, [location.key, leaving])

  const stayHere = useCallback(() => {
    const back = knownIndex.current - historyIndex()
    setLeaving(null)
    if (back !== 0) {
      window.history.go(back)
    }
  }, [])

  const expire = useCallback(() => {
    void authApi.logout().catch(() => undefined)
    dispatch(sessionExpired())
  }, [dispatch])

  const verify = useCallback(async () => {
    const now = Date.now()
    if (now - lastCheck.current < RECHECK_GAP_MS) {
      return
    }
    lastCheck.current = now
    try {
      await authApi.me()
      lastRefresh.current = now
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        dispatch(sessionExpired())
      }
    }
  }, [dispatch])

  const stay = useCallback(() => {
    const now = Date.now()
    lastActivity.current = now
    writeActivity(now)
    setRemaining(IDLE_LIMIT_MS)
    lastCheck.current = 0
    void verify()
  }, [verify])

  useEffect(() => {
    if (!signedIn) {
      return undefined
    }
    const start = Date.now()
    lastActivity.current = start
    lastRefresh.current = start
    writeActivity(start)
    setRemaining(IDLE_LIMIT_MS)

    const onActivity = () => {
      const now = Date.now()
      if (IDLE_LIMIT_MS - (now - lastActivity.current) <= WARNING_MS) {
        return
      }
      lastActivity.current = now
      if (now - Number(window.localStorage.getItem(ACTIVITY_KEY) ?? 0) > 1000) {
        writeActivity(now)
      }
      if (now - lastRefresh.current > REFRESH_EVERY_MS) {
        lastRefresh.current = now
        void verify()
      }
    }

    const tick = () => {
      const idle = Date.now() - Math.max(lastActivity.current, readActivity(lastActivity.current))
      const left = IDLE_LIMIT_MS - idle
      if (left <= 0) {
        expire()
        return
      }
      setRemaining(left)
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tick()
        void verify()
      }
    }
    const onFocus = () => void verify()
    const onHistory = () => {
      if (!staysSignedIn(window.location.pathname) && historyIndex() !== knownIndex.current) {
        setLeaving(historyIndex())
      }
      void verify()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === HINT_KEY && event.newValue === null) {
        dispatch(sessionExpired())
      }
    }

    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, onActivity, { passive: true })
    }
    window.addEventListener('mousemove', onActivity, { passive: true })
    window.addEventListener('focus', onFocus)
    window.addEventListener('popstate', onHistory)
    window.addEventListener('pageshow', onHistory)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(tick, 1000)

    return () => {
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, onActivity)
      }
      window.removeEventListener('mousemove', onActivity)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('popstate', onHistory)
      window.removeEventListener('pageshow', onHistory)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [signedIn, expire, verify, dispatch])

  if (!signedIn) {
    return null
  }
  const warning = remaining <= WARNING_MS
  const inPortal = location.pathname.startsWith('/portal')

  return (
    <>
      {inPortal ? (
        <p className="session-timer" aria-hidden="true">
          Auto sign-out in {formatRemaining(remaining)}
        </p>
      ) : null}
      {leaving !== null && !warning ? (
        <Dialog
          title="Sign out?"
          onClose={stayHere}
          footer={
            <>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setLeaving(null)
                  expire()
                }}
              >
                Sign out
              </button>
              <button type="button" className="btn btn--primary" onClick={stayHere}>
                Stay signed in
              </button>
            </>
          }
        >
          <p>You are leaving your portal. Going back or forward to a public page will end your session. Do you want to sign out?</p>
        </Dialog>
      ) : null}
      {warning ? (
        <Dialog
          title="Still there?"
          onClose={stay}
          footer={
            <>
              <button type="button" className="btn btn--secondary" onClick={expire}>
                Sign out now
              </button>
              <button type="button" className="btn btn--primary" onClick={stay}>
                Stay signed in
              </button>
            </>
          }
        >
          <p role="timer">
            For your safety you will be signed out in <strong>{formatRemaining(remaining)}</strong> because there has been no activity.
          </p>
        </Dialog>
      ) : null}
    </>
  )
}
