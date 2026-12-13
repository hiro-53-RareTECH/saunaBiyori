import { apiFetch } from './client'

/** 記録のレスポンス（docs/api.md の Record） */
export type SaunaRecord = {
  id: number
  saunaName: string
  /** YYYY-MM-DD */
  visitDay: string
  /** sort_order 順。先頭がサムネイル。url は署名付き（1時間有効） */
  photos: { id: number; url: string }[]
  saunaRoom: number
  coldBath: number
  relaxationArea: number
  overallScore: number
  favorite: boolean
  feedback: string | null
}

/** 作成・編集のリクエスト */
export type SaunaRecordInput = {
  saunaName: string
  visitDay: string
  /** 表示順（先頭がサムネイル）。0〜5件。complete 済みの自分の写真だけ。編集で外した写真はサーバーで削除される */
  photoIds: number[]
  saunaRoom: number
  coldBath: number
  relaxationArea: number
  overallScore: number
  favorite: boolean
  feedback: string
}

export function getRecord(id: number): Promise<SaunaRecord> {
  return apiFetch<SaunaRecord>(`/api/sauna-records/${id}`)
}

export function createRecord(input: SaunaRecordInput): Promise<SaunaRecord> {
  return apiFetch<SaunaRecord>('/api/sauna-records', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateRecord(id: number, input: SaunaRecordInput): Promise<SaunaRecord> {
  return apiFetch<SaunaRecord>(`/api/sauna-records/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

/** 削除（204）。写真の S3 オブジェクトは API 側でコミット後に削除する（docs/decisions.md #60） */
export function deleteRecord(id: number): Promise<void> {
  return apiFetch<void>(`/api/sauna-records/${id}`, { method: 'DELETE' })
}

/** お気に入りの登録（PUT）・解除（DELETE）。204。何度呼んでも同じ結果（docs/decisions.md #9） */
export function setFavorite(id: number, favorite: boolean): Promise<void> {
  return apiFetch<void>(`/api/sauna-records/${id}/favorite`, { method: favorite ? 'PUT' : 'DELETE' })
}

/** 一覧の並び順（docs/api.md） */
export const RECORD_SORT_KEYS = ['new', 'old', 'rating', 'favorite'] as const
export type RecordSortKey = (typeof RECORD_SORT_KEYS)[number]

/** 一覧の1件 */
export type RecordListItem = {
  id: number
  saunaName: string
  /** YYYY-MM-DD */
  visitDay: string
  /** sort_order 0 の写真の署名付きURL（1時間有効）。写真がなければ null */
  thumbnailUrl: string | null
  saunaRoom: number
  coldBath: number
  relaxationArea: number
  overallScore: number
  favorite: boolean
  feedback: string | null
}

/** 一覧のレスポンス。page は実際に返したページ（範囲外を指定すると最後のページ） */
export type RecordPage = {
  records: RecordListItem[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export function listRecords(sort: RecordSortKey, page: number): Promise<RecordPage> {
  const query = new URLSearchParams({ sort, page: String(page) })
  return apiFetch<RecordPage>(`/api/sauna-records?${query}`)
}
