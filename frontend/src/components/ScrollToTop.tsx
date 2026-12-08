import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

export function ScrollToTop() {
  const { pathname } = useLocation()
  const type = useNavigationType()
  const previous = useRef(pathname)

  useEffect(() => {
    if (previous.current !== pathname && type !== 'POP') {
      window.scrollTo(0, 0)
    }
    previous.current = pathname
  }, [pathname, type])

  return null
}
