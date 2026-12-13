import { Navigate, Outlet } from 'react-router'
import { useAuthStatus } from './useAuthStatus'

/** ログイン前の画面（/、/login、/signup）。ログイン済みなら /records へ */
export function GuestOnly() {
  const status = useAuthStatus()
  if (status === 'loading') return null
  if (status === 'signedIn') return <Navigate to="/records" replace />
  return <Outlet />
}
