import { fetchAuthSession } from 'aws-amplify/auth'

/**
 * API を呼ぶ共通の関数。画面から fetch を直接呼ばず、src/api/ の関数を通す。
 * ログイン中は Authorization: Bearer <Cognito のアクセストークン> を付ける。
 * トークンの期限が切れていれば fetchAuthSession() がリフレッシュトークンで更新する。
 */
export class ApiError extends Error {
  readonly status: number
  readonly errors: Record<string, string>

  constructor(status: number, message: string, errors: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const { tokens } = await fetchAuthSession()
  if (tokens?.accessToken) {
    headers.set('Authorization', `Bearer ${tokens.accessToken.toString()}`)
  }

  const res = await fetch(path, { ...init, headers })

  if (!res.ok) {
    // エラーの形: { "message": "...", "errors": { "項目名": "メッセージ" } }（docs/api.md）
    const body = (await res.json().catch(() => ({}))) as {
      message?: string
      errors?: Record<string, string>
    }
    throw new ApiError(res.status, body.message ?? res.statusText, body.errors ?? {})
  }

  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}
