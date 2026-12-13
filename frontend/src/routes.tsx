import type { RouteObject } from 'react-router'
import { GuestOnly } from './auth/GuestOnly'
import { RequireAuth } from './auth/RequireAuth'
import Login from './pages/Login'
import MyPagePlaceholder from './pages/MyPagePlaceholder'
import NewPassword from './pages/NewPassword'
import NotFound from './pages/NotFound'
import PasswordChanged from './pages/PasswordChanged'
import PasswordReset from './pages/PasswordReset'
import RecordDetail from './pages/RecordDetail'
import RecordForm from './pages/RecordForm'
import RecordList from './pages/RecordList'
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
  // パスワード再設定はログイン済みの人も使う（忘れたとき）ため、ガードを付けない（docs/decisions.md #48）
  { path: '/password-reset', element: <PasswordReset /> },
  { path: '/new-password', element: <NewPassword /> },
  { path: '/completed-password', element: <PasswordChanged /> },
  {
    // 未ログインなら /login へ
    element: <RequireAuth />,
    children: [
      { path: '/records', element: <RecordList /> },
      { path: '/records/new', element: <RecordForm /> },
      { path: '/records/:id', element: <RecordDetail /> },
      { path: '/records/:id/edit', element: <RecordForm /> },
      // 4章で MyPage に置き換える
      { path: '/mypage', element: <MyPagePlaceholder /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]
