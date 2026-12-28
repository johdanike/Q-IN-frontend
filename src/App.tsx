import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from './components/ui'
import { AppShell } from './components/layout/AppShell'
import { AppProviders } from './components/AppProviders'
import { useAuthStore } from './stores/auth'
import type { Role } from './lib/types'
import { LoginPage } from './pages/auth/LoginPage'
import { AdminLoginPage } from './pages/auth/AdminLoginPage'
import { RegisterPage } from './pages/auth/RegisterPage'
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage'
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage'
import { JoinPage } from './pages/JoinPage'
import { LandingPage } from './pages/LandingPage'
import { DashboardPage } from './pages/DashboardPage'
import { QueuesPage } from './pages/QueuesPage'
import { QueueDetailPage } from './pages/QueueDetailPage'
import { QueueQrPage } from './pages/QueueQrPage'
import { QueueDisplayPage } from './pages/QueueDisplayPage'
import { CohortsPage } from './pages/CohortsPage'
import { QueueHistoryPage } from './pages/QueueHistoryPage'
import { AdminPage } from './pages/AdminPage'
import { SuperAdminPage } from './pages/SuperAdminPage'
import { SettingsPage } from './pages/SettingsPage'
import { NotFoundPage } from './pages/NotFoundPage'

const ChatPage = lazy(() => import('./app/chat/page'))
const TopicPage = lazy(() => import('./app/chat/[topicId]/page'))
const MentionsPage = lazy(() => import('./app/chat/mentions/page'))

function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const user = useAuthStore((state) => state.user)
  const location = useLocation()

  if (!user) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/app/dashboard" replace />

  return <>{children}</>
}

export default function App() {
  // Pick up role, name or cohort changes made since the last visit.
  useEffect(() => {
    void useAuthStore.getState().fetchUserProfile()
  }, [])

  return (
    <BrowserRouter>
      <AppProviders>
        <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/join"
          element={
            <ProtectedRoute>
              <JoinPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/display/:queueId"
          element={
            <ProtectedRoute roles={['ADMIN', 'SUPER_ADMIN']}>
              <QueueDisplayPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/app/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="queues" element={<QueuesPage />} />
          <Route path="queues/:queueId" element={<QueueDetailPage />} />
          <Route
            path="qr/:queueId"
            element={
              <ProtectedRoute roles={['ADMIN', 'SUPER_ADMIN']}>
                <QueueQrPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="chat"
            element={
              <Suspense fallback={null}>
                <ChatPage />
              </Suspense>
            }
          >
            <Route path="mentions" element={<MentionsPage />} />
            <Route path=":topicId" element={<TopicPage />} />
          </Route>
          <Route
            path="cohorts"
            element={
              <ProtectedRoute roles={['ADMIN', 'SUPER_ADMIN']}>
                <CohortsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="history"
            element={
              <ProtectedRoute roles={['ADMIN', 'SUPER_ADMIN']}>
                <QueueHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="admin"
            element={
              <ProtectedRoute roles={['ADMIN', 'SUPER_ADMIN']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="super-admin"
            element={
              <ProtectedRoute roles={['SUPER_ADMIN']}>
                <SuperAdminPage />
              </ProtectedRoute>
            }
          />
          <Route path="settings" element={<SettingsPage />} />
        </Route>


        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster />
    </AppProviders>
    </BrowserRouter>
  )
}
