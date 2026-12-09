import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { PageLoader } from '../../components/PageLoader'
import '../../styles/admin.css'

export default function AdminLayout() {
  return (
    <div className="admin-shell">
      <div className="admin-content">
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  )
}
