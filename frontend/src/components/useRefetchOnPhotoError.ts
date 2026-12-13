import { isPhotoUrlMaybeExpired } from '../lib/photoUrl'

type RefetchableQuery = {
  /** データを取得した時刻（ミリ秒。TanStack Query の dataUpdatedAt） */
  dataUpdatedAt: number
  refetch: (options?: { cancelRefetch?: boolean }) => Promise<unknown>
}

/**
 * 写真が読めなかったときに、署名付きURLの期限切れの可能性があればクエリを取り直す（lib/photoUrl.ts）。
 * 複数の写真が同時に失敗しても、取り直しは1回にまとめる（cancelRefetch: false）。
 */
export function useRefetchOnPhotoError(query: RefetchableQuery) {
  return () => {
    if (isPhotoUrlMaybeExpired(query.dataUpdatedAt)) void query.refetch({ cancelRefetch: false })
  }
}
