import { apiFetch } from './client'

/** 受け付ける写真の形式と大きさ（docs/api.md の「写真」。サーバーでも同じ確認をする） */
export const PHOTO_TYPES = ['image/jpeg', 'image/png'] as const
export const MAX_PHOTO_SIZE = 10 * 1024 * 1024

/** POST /api/photos/upload-url。PENDING で仮登録され、uploadUrl は5分有効 */
export function requestUploadUrl(contentType: string, size: number): Promise<{ photoId: number; uploadUrl: string }> {
  return apiFetch('/api/photos/upload-url', {
    method: 'POST',
    body: JSON.stringify({ contentType, size }),
  })
}

/**
 * 署名付きURLへブラウザから S3 に直接 PUT する。
 * apiFetch は使わない（Authorization を付けると S3 の署名と食い違う）。Content-Type は署名に含まれるので、発行時と同じものを付ける。
 */
export async function putToS3(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
  if (!res.ok) throw new Error(`S3 へのアップロードに失敗しました（${res.status}）`)
}

/** POST /api/photos/{id}/complete。S3 上のファイルを確認して UPLOADED にする */
export function completeUpload(photoId: number): Promise<void> {
  return apiFetch<void>(`/api/photos/${photoId}/complete`, { method: 'POST' })
}

/** 1枚をアップロードし、記録の photoIds に使える写真の id を返す（docs/api.md の「ブラウザ側の手順」1〜3） */
export async function uploadPhoto(file: File): Promise<number> {
  const { photoId, uploadUrl } = await requestUploadUrl(file.type, file.size)
  await putToS3(uploadUrl, file)
  await completeUpload(photoId)
  return photoId
}
