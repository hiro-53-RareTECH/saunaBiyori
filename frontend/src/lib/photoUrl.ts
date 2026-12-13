/**
 * 表示用の署名付きURLは1時間有効（docs/api.md）。画面のキャッシュ（TanStack Query）は既定のまま
 * （staleTime 0 で画面を開くたびに取り直し、使われないデータは gcTime 5分で捨てる）なので、1時間より古いURLは普通は使わない。
 * 画面を開いたまま1時間を過ぎたときのために、画像が読めなかったら取り直す（docs/decisions.md #59）。
 *
 * 取得したばかりのURLで読めないのは期限切れではない（画像がない・通信エラーなど）ので、取り直さない。
 * 取り直しても同じように失敗し、取り直しが止まらなくなるため。
 */
export const PHOTO_URL_RETRY_AFTER_MS = 60_000

/** fetchedAt（ミリ秒）に取得した署名付きURLが、期限切れの可能性があるか */
export function isPhotoUrlMaybeExpired(fetchedAt: number, now = Date.now()): boolean {
  return now - fetchedAt >= PHOTO_URL_RETRY_AFTER_MS
}
