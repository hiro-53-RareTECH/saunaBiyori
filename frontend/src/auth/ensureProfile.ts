import { fetchUserAttributes } from 'aws-amplify/auth'
import { ApiError } from '../api/client'
import { createProfile, getProfile, type Profile } from '../api/profile'

/**
 * ログイン直後に呼ぶ。プロフィール（users の行）がなければ作る。
 * 初回ログインでは users に行がないため GET /api/profile が 404 になる（docs/api.md）。
 * username は新規登録時に Cognito に保存した preferred_username。
 */
export async function ensureProfile(): Promise<Profile> {
  try {
    return await getProfile()
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error
  }
  const attributes = await fetchUserAttributes()
  return createProfile(attributes.preferred_username ?? '')
}
