/** Cognito（Amplify）のエラーを画面に出す日本語にする */
const messages: Record<string, string> = {
  NotAuthorizedException: 'メールアドレスまたはパスワードが正しくありません',
  UsernameExistsException: 'このメールアドレスは既に登録されています',
  // メールアドレス変更で、ほかのアカウントが使っているアドレスを指定した
  AliasExistsException: 'このメールアドレスはすでに使われています',
  InvalidPasswordException: 'パスワードは8文字以上で入力してください',
  CodeMismatchException: '確認コードが正しくありません',
  ExpiredCodeException: '確認コードの有効期限が切れています。コードを再送信してください',
  LimitExceededException: '送信回数の上限に達しました。しばらくしてからお試しください',
  TooManyRequestsException: '送信回数の上限に達しました。しばらくしてからお試しください',
  TooManyFailedAttemptsException: '送信回数の上限に達しました。しばらくしてからお試しください',
}

export const DEFAULT_ERROR_MESSAGE = 'エラーが発生しました。時間をおいてもう一度お試しください'

/** overrides: 場面によって意味が変わるエラーの言い換え（パスワード変更の NotAuthorizedException など） */
export function authErrorMessage(error: unknown, overrides: Record<string, string> = {}): string {
  const name = error instanceof Error ? error.name : ''
  return overrides[name] ?? messages[name] ?? DEFAULT_ERROR_MESSAGE
}
