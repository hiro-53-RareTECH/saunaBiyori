import type { RouteObject } from 'react-router'
import { GuestOnly } from './auth/GuestOnly'
import { RequireAuth } from './auth/RequireAuth'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import RecordListPlaceholder from './pages/RecordListPlaceholder'
import SignUp from './pages/SignUp'
import SignUpConfirm from './pages/SignUpConfirm'
import Start from './pages/Start'

/**
 * 画面のURL（docs/screens.md）。API の URL（/api/...）とは別物。
 */
export const routes: RouteObject[] = [
  {
    // ログイン済みなら /records へ
    element: <GuestOnly />,
    children: [
      { path: '/', element: <Start /> },
      { path: '/login', element: <Login /> },
      { path: '/signup', element: <SignUp /> },
    ],
  },
  // 確認コードの入力後に自動ログインしてから /records へ移動するため、ガードを付けない
  { path: '/signup/confirm', element: <SignUpConfirm /> },
  {
    // 未ログインなら /login へ
    element: <RequireAuth />,
    children: [{ path: '/records', element: <RecordListPlaceholder /> }],
  },
  { path: '*', element: <NotFound /> },
]
