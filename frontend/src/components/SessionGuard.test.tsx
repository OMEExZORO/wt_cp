import { act, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { setupStore } from '../app/store'
import { setSessionHint } from '../features/auth/sessionHint'
import { makeUser, mockApi } from '../test/utils'
import { IDLE_LIMIT_MS, SessionGuard, WARNING_MS, formatRemaining } from './SessionGuard'
import { userUpdated } from '../features/auth/authSlice'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(path = '/portal/patient') {
  vi.useFakeTimers()
  const fetchMock = mockApi(() => undefined, makeUser('patient'))
  const store = setupStore()
  store.dispatch(userUpdated(makeUser('patient')))
  setSessionHint()
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <SessionGuard />
      </MemoryRouter>
    </Provider>,
  )
  return { store, fetchMock }
}

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

describe('SessionGuard', () => {
  it('formats the countdown', () => {
    expect(formatRemaining(61_000)).toBe('1:01')
    expect(formatRemaining(0)).toBe('0:00')
  })

  it('shows a countdown in the portal and nothing before the warning', () => {
    setup()
    expect(screen.getByText(/Auto sign-out in 15:00/)).toBeInTheDocument()
    advance(60_000)
    expect(screen.getByText(/Auto sign-out in 14:00/)).toBeInTheDocument()
    expect(screen.queryByText('Still there?')).not.toBeInTheDocument()
  })

  it('warns one minute before the end and signs the user out when nobody answers', () => {
    const { store } = setup()
    advance(IDLE_LIMIT_MS - WARNING_MS + 1000)
    expect(screen.getByText('Still there?')).toBeInTheDocument()
    expect(store.getState().auth.user).not.toBeNull()
    advance(WARNING_MS)
    expect(store.getState().auth.user).toBeNull()
    expect(store.getState().auth.status).toBe('guest')
    expect(store.getState().auth.sessionExpired).toBe(true)
  })

  it('stays signed in when the user answers the warning', () => {
    const { store } = setup()
    advance(IDLE_LIMIT_MS - WARNING_MS + 1000)
    act(() => screen.getByRole('button', { name: 'Stay signed in' }).click())
    expect(screen.queryByText('Still there?')).not.toBeInTheDocument()
    advance(WARNING_MS + 5000)
    expect(store.getState().auth.user).not.toBeNull()
  })

  it('treats activity as proof the user is present', () => {
    const { store } = setup()
    advance(10 * 60_000)
    act(() => void window.dispatchEvent(new Event('pointerdown')))
    advance(10 * 60_000)
    expect(store.getState().auth.user).not.toBeNull()
    expect(screen.queryByText('Still there?')).not.toBeInTheDocument()
  })

  it('signs out at once when the laptop wakes up after a long sleep', () => {
    const { store } = setup()
    vi.setSystemTime(Date.now() + IDLE_LIMIT_MS + 5000)
    advance(1000)
    expect(store.getState().auth.user).toBeNull()
  })

  it('signs out when another window signs out', () => {
    const { store } = setup()
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'dc_session_hint', newValue: null })))
    expect(store.getState().auth.user).toBeNull()
  })

  it('signs out when the server says the session is gone after Back or Forward', async () => {
    vi.useFakeTimers()
    mockApi(() => undefined, null)
    const store = setupStore()
    store.dispatch(userUpdated(makeUser('patient')))
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/portal/patient']}>
          <SessionGuard />
        </MemoryRouter>
      </Provider>,
    )
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(store.getState().auth.user).toBeNull()
  })
})
