import { useEffect, useRef, useState } from 'react'
import { MAX_PHOTO_SIZE, PHOTO_TYPES, uploadPhoto } from '../api/photos'
import { isPhotoUrlMaybeExpired } from '../lib/photoUrl'

export const MAX_PHOTOS = 5

/** 写真欄の1枚。uploading: アップロード中、done: photoId が使える、error: 失敗（photoIds に入れない） */
export type PhotoItem = {
  key: string
  /** 表示用。選んだファイルは URL.createObjectURL、保存済みの写真は署名付きURL */
  src: string
  /** createObjectURL で作った URL か（削除時・アンマウント時に revoke する） */
  local: boolean
  status: 'uploading' | 'done' | 'error'
  photoId?: number
}

/** 画面での事前チェック（最終的な確認はサーバーの complete）。問題があればメッセージを返す */
function checkFile(file: File): string | undefined {
  // iPhone の HEIC などもここで弾く
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'jpg か png の写真を選んでください'
  if (file.size > MAX_PHOTO_SIZE) return '10MB以下の写真を選んでください'
  return undefined
}

type SavedPhoto = { id: number; url: string }

/**
 * 写真欄の状態。選んだファイルはすぐにアップロードし（docs/api.md の手順）、並び順（先頭がサムネイル）を持つ。
 * 画面上の削除では API を呼ばない（使われなかった写真はサーバーの定期処理で消える。docs/decisions.md #58）。
 *
 * @param initial 保存済みの写真（編集時）。url は署名付き
 * @param reload 編集時: initial を取得した時刻（ミリ秒）と、保存済みの写真の署名付きURLを取り直す関数。
 *   保存済みの写真が読めず、期限切れの可能性があるときに呼ぶ
 */
export function usePhotoUploads(
  initial: SavedPhoto[],
  reload?: { fetchedAt: number; load: () => Promise<SavedPhoto[]> },
) {
  const [items, setItems] = useState<PhotoItem[]>(() =>
    initial.map((photo) => ({ key: `saved-${photo.id}`, src: photo.url, local: false, status: 'done', photoId: photo.id })),
  )
  const [pickError, setPickError] = useState<string>()
  const nextKey = useRef(0)
  // 保存済みの写真の URL を取得した時刻と、取り直し中か
  const savedFetchedAt = useRef(reload?.fetchedAt ?? 0)
  const reloading = useRef(false)
  // createObjectURL で作った URL。アンマウント時にまとめて解放する
  const objectUrls = useRef(new Set<string>())

  useEffect(() => {
    const urls = objectUrls.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  function setStatus(key: string, patch: Partial<PhotoItem>) {
    // 削除済み（items にない）なら何もしない＝結果を捨てる
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function addFiles(files: File[]) {
    const problems = files.map(checkFile).filter((m) => m !== undefined)
    const valid = files.filter((file) => checkFile(file) === undefined)
    const room = MAX_PHOTOS - items.length
    const accepted = valid.slice(0, Math.max(room, 0))
    if (valid.length > accepted.length) problems.push(`写真は最大${MAX_PHOTOS}枚までです`)
    setPickError(problems[0])

    const added = accepted.map((file) => {
      const src = URL.createObjectURL(file)
      objectUrls.current.add(src)
      const key = `new-${nextKey.current++}`
      void uploadPhoto(file).then(
        (photoId) => setStatus(key, { status: 'done', photoId }),
        () => setStatus(key, { status: 'error' }),
      )
      return { key, src, local: true, status: 'uploading' } satisfies PhotoItem
    })
    if (added.length > 0) setItems((prev) => [...prev, ...added])
  }

  function remove(key: string) {
    const item = items.find((i) => i.key === key)
    if (item?.local) {
      URL.revokeObjectURL(item.src)
      objectUrls.current.delete(item.src)
    }
    setItems((prev) => prev.filter((i) => i.key !== key))
  }

  /** サムネイルにする＝先頭へ移す */
  function makeThumbnail(key: string) {
    setItems((prev) => {
      const target = prev.find((i) => i.key === key)
      return target ? [target, ...prev.filter((i) => i.key !== key)] : prev
    })
  }

  /**
   * 保存済みの写真が読めなかったとき。期限切れの可能性があれば URL を取り直し、保存済みの写真の src だけを差し替える
   * （並び順・入力中の内容はそのまま）。取り直しに失敗したら何もしない（プレースホルダーのまま）。
   */
  function handleSavedImageError() {
    if (!reload || reloading.current || !isPhotoUrlMaybeExpired(savedFetchedAt.current)) return
    reloading.current = true
    reload
      .load()
      .then((photos) => {
        savedFetchedAt.current = Date.now()
        const urls = new Map(photos.map((photo) => [`saved-${photo.id}`, photo.url]))
        setItems((prev) => prev.map((item) => ({ ...item, src: urls.get(item.key) ?? item.src })))
      })
      .catch(() => {})
      .finally(() => {
        reloading.current = false
      })
  }

  return {
    items,
    handleSavedImageError,
    pickError,
    addFiles,
    remove,
    makeThumbnail,
    uploading: items.some((i) => i.status === 'uploading'),
    /** 記録の photoIds（表示順。失敗した写真は入れない） */
    photoIds: items.flatMap((i) => (i.status === 'done' && i.photoId !== undefined ? [i.photoId] : [])),
  }
}
