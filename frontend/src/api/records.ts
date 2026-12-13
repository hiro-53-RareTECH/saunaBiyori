import { apiFetch } from './client'

/** 記録のレスポンス（docs/api.md の Record） */
export type SaunaRecord = {
  id: number
  saunaName: string
  /** YYYY-MM-DD */
  visitDay: string
  /** sort_order 順。先頭がサムネイル。写真機能（3章）までは常に空 */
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
  /** 表示順。写真機能（3章）までは空の配列だけ受け付ける */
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
