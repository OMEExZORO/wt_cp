import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import { setUnauthorizedHandler } from './api/client'
import App from './App'
import { store } from './app/store'
import { ThemeProvider } from './context/ThemeContext'
import { HISTORY_RETURN_KEY, sessionExpired } from './features/auth/authSlice'
import './styles/tokens.css'
import './index.css'
import './styles/site.css'
import './styles/home.css'
import './styles/booking.css'

setUnauthorizedHandler(() => {
  store.dispatch(sessionExpired())
})

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    try {
      window.sessionStorage.setItem(HISTORY_RETURN_KEY, '1')
    } catch {
      void 0
    }
    window.location.reload()
  }
})

const rootElement = document.getElementById('root')

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <Provider store={store}>
        <ThemeProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <App />
          </BrowserRouter>
        </ThemeProvider>
      </Provider>
    </StrictMode>,
  )
}
