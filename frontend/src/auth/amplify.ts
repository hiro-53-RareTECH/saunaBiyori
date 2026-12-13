import { Amplify } from 'aws-amplify'

/**
 * Amplify（Cognito）の設定。main.tsx で一度だけ呼ぶ。
 * ID は compose がルートの .env から渡す（本番ではビルド時に埋め込まれる）。
 */
export function configureAmplify() {
  const userPoolId = import.meta.env.VITE_USER_POOL_ID ?? ''
  const userPoolClientId = import.meta.env.VITE_USER_POOL_CLIENT_ID ?? ''
  if (!userPoolId || !userPoolClientId) {
    console.warn('VITE_USER_POOL_ID / VITE_USER_POOL_CLIENT_ID が未設定のため、ログインできません（.env を確認）')
  }

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        loginWith: { email: true },
      },
    },
  })
}
