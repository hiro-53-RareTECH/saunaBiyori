import { resetPassword } from 'aws-amplify/auth'

/**
 * パスワード再設定の確認コードを送る（PasswordReset の送信と NewPassword の再送信）。
 * 登録されていないメールアドレスでも成功として扱い、登録の有無を画面で分からなくする（docs/decisions.md #40）。
 * ユーザープールの PreventUserExistenceErrors で通常は UserNotFoundException は来ないが、念のため。
 */
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await resetPassword({ username: email })
  } catch (error) {
    if (error instanceof Error && error.name === 'UserNotFoundException') return
    throw error
  }
}
