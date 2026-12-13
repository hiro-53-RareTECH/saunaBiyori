import { useMutation, useQueryClient } from '@tanstack/react-query'
import { signOut } from 'aws-amplify/auth'
import { useNavigate } from 'react-router'
import { Button } from '../components/Button'
import { PageLayout } from '../components/PageLayout'

/**
 * サウナ記録一覧の仮画面（1章の動作確認用）。2章で RecordList に置き換える。
 * ログアウトボタンも仮。4章のマイページで正式なものに置き換える。
 */
export default function RecordListPlaceholder() {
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
    <PageLayout>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <h1 className="text-xl">サウナ記録一覧（準備中）</h1>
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
