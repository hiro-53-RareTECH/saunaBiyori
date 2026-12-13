import { useMutation, useQueryClient } from '@tanstack/react-query'
import { signOut } from 'aws-amplify/auth'
import { useNavigate } from 'react-router'
import { Button } from '../components/Button'
import { PageLayout } from '../components/PageLayout'
import { ScreenHeader } from '../components/ScreenHeader'

/**
 * マイページの仮画面（/mypage）。4章で MyPage に置き換える。
 * ログアウトボタンも仮（1章で一覧の仮画面に置いたものを移した）。
 */
export default function MyPagePlaceholder() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const logout = useMutation({
    mutationFn: () => signOut(),
    onSuccess: () => {
      queryClient.clear()
      navigate('/', { replace: true })
    },
  })

  return (
    <PageLayout header={<ScreenHeader backTo="/records" />}>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <h1 className="text-xl">マイページ（準備中）</h1>
        {logout.isError && (
          <p role="alert" className="text-xs text-danger">
            ログアウトできませんでした。もう一度お試しください
          </p>
        )}
        <Button variant="secondary" disabled={logout.isPending} onClick={() => logout.mutate()}>
          ログアウト（仮）
        </Button>
      </div>
    </PageLayout>
  )
}
