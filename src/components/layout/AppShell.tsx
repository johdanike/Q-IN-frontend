import { Outlet, useLocation, useMatch } from 'react-router-dom'
import { ErrorBoundary } from '../ErrorBoundary'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { IncomingSwapBanner } from '../../features/queue-swap/components/IncomingSwapBanner'
import { useQueueStatusSync } from '../../hooks/useQueueStatusSync'
import { useQueueStore } from '../../stores/queue'

export function AppShell() {
  const queueId = useMatch('/app/queues/:queueId')?.params.queueId
  const { pathname } = useLocation()
  const syncError = useQueueStore((state) => state.syncError)

  useQueueStatusSync(queueId)

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Sidebar />
      <div className="lg:pl-72">
        <Topbar />
        {syncError ? (
          <p
            role="status"
            className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[12.5px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            What you see may be out of date. {syncError} Retrying automatically.
          </p>
        ) : null}
        <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <IncomingSwapBanner />
    </div>
  )
}
