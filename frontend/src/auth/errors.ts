/** Cognito（Amplify）のエラーを画面に出す日本語にする */
const messages: Record<string, string> = {
  NotAuthorizedException: 'メールアドレスまたはパスワードが正しくありません',
  UsernameExistsException: 'このメールアドレスは既に登録されています',
  InvalidPasswordException: 'パスワードは8文字以上で入力してください',
  CodeMismatchException: '確認コードが正しくありません',
  ExpiredCodeException: '確認コードの有効期限が切れています。コードを再送信してください',
  LimitExceededException: '送信回数の上限に達しました。しばらくしてからお試しください',
  TooManyRequestsException: '送信回数の上限に達しました。しばらくしてからお試しください',
  TooManyFailedAttemptsException: '送信回数の上限に達しました。しばらくしてからお試しください',
}

export const DEFAULT_ERROR_MESSAGE = 'エラーが発生しました。時間をおいてもう一度お試しください'

export function authErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  return messages[name] ?? DEFAULT_ERROR_MESSAGE
}
