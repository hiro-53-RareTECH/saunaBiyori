import { getCurrentUser } from 'aws-amplify/auth'
import { useEffect, useState } from 'react'

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut'

/** ログインしているか（Amplify が保存したトークンで判定する。通信はしない） */
export function useAuthStatus(): AuthStatus {
  const [status, setStatus] = useState<AuthStatus>('loading')

  useEffect(() => {
    let active = true
    getCurrentUser()
      .then(() => active && setStatus('signedIn'))
      .catch(() => active && setStatus('signedOut'))
    return () => {
      active = false
    }
  }, [])

  return status
}
