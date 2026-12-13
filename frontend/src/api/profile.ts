import { apiFetch } from './client'
import { putToS3 } from './photos'

export type Profile = {
  id: number
  username: string
  profileImageUrl: string | null
  totalCount: number
}

export function getProfile(): Promise<Profile> {
  return apiFetch<Profile>('/api/profile')
}

export function createProfile(username: string): Promise<Profile> {
  return apiFetch<Profile>('/api/profile', {
    method: 'POST',
    body: JSON.stringify({ username }),
  })
}

export type UpdatedProfile = Omit<Profile, 'totalCount'>

/** ユーザー名の変更。レスポンスに totalCount は含まれない（docs/api.md） */
export function updateProfile(username: string): Promise<UpdatedProfile> {
  return apiFetch<UpdatedProfile>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify({ username }),
  })
}

/** 受け付けるプロフィール画像の大きさ（docs/api.md。形式は写真と同じ jpg・png。サーバーでも同じ確認をする） */
export const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024

/** POST /api/profile/image/upload-url。uploadUrl は5分有効 */
export function requestProfileImageUploadUrl(contentType: string, size: number): Promise<{ key: string; uploadUrl: string }> {
  return apiFetch('/api/profile/image/upload-url', {
    method: 'POST',
    body: JSON.stringify({ contentType, size }),
  })
}

/** PUT /api/profile/image。古い画像はサーバーが削除する */
export function setProfileImage(key: string): Promise<{ profileImageUrl: string }> {
  return apiFetch('/api/profile/image', { method: 'PUT', body: JSON.stringify({ key }) })
}

/** DELETE /api/profile/image */
export function deleteProfileImage(): Promise<void> {
  return apiFetch<void>('/api/profile/image', { method: 'DELETE' })
}

/**
 * 画像をアップロードしてプロフィールに設定する。
 * PUT /api/profile/image の前に画面を閉じると、S3 に設定されない画像が残る（6章の孤立ファイルの掃除。docs/decisions.md #62）
 */
export async function uploadProfileImage(file: File): Promise<{ profileImageUrl: string }> {
  const { key, uploadUrl } = await requestProfileImageUploadUrl(file.type, file.size)
  await putToS3(uploadUrl, file)
  return setProfileImage(key)
}
