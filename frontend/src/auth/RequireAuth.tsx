import { Navigate, Outlet } from 'react-router'
import { useAuthStatus } from './useAuthStatus'

/** 認証が必要な画面のガード。未ログインなら /login へ */
export function RequireAuth() {
  const status = useAuthStatus()
  if (status === 'loading') return null
  if (status === 'signedOut') return <Navigate to="/login" replace />
  return <Outlet />
}
