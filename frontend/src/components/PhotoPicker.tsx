import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { PHOTO_TYPES } from '../api/photos'
import { CameraIcon, PlusIcon } from './icons'
import { PhotoImage } from './PhotoImage'
import { MAX_PHOTOS, type PhotoItem, type usePhotoUploads } from './usePhotoUploads'

type Props = {
  photos: ReturnType<typeof usePhotoUploads>
  /** API の 400（errors.photoIds） */
  error?: string
}

/**
 * 写真欄（docs/screens/RecordForm.png）。3列に写真を並べ、空いている枠は「写真を追加」。
 * 写真を押すと「サムネイルにする」「削除」のメニューを出す（ドラッグでの並び替えはしない）。
 */
export function PhotoPicker({ photos, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuKey, setMenuKey] = useState<string>()
  const closeMenu = useCallback(() => setMenuKey(undefined), [])
  const { items } = photos

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    photos.addFiles(Array.from(e.target.files ?? []))
    // 同じファイルをもう一度選べるようにする
    e.target.value = ''
  }

  const message = photos.pickError ?? error

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby="photo-note">
      <legend className="mb-2 text-xs font-bold text-ink">写真（最大{MAX_PHOTOS}枚）</legend>
      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_TYPES.join(',')}
        multiple
        hidden
        aria-label="写真を選ぶ"
        onChange={handleChange}
      />
      <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
        {items.map((item, index) => (
          <PhotoSlot
            key={item.key}
            item={item}
            index={index}
            menuOpen={menuKey === item.key}
            onToggleMenu={() => setMenuKey(menuKey === item.key ? undefined : item.key)}
            onCloseMenu={closeMenu}
            onThumbnail={() => {
              photos.makeThumbnail(item.key)
              setMenuKey(undefined)
            }}
            onRemove={() => {
              photos.remove(item.key)
              setMenuKey(undefined)
            }}
            onImageError={item.local ? undefined : photos.handleSavedImageError}
          />
        ))}
        {Array.from({ length: MAX_PHOTOS - items.length }, (_, i) => (
          <button
            key={`empty-${i}`}
            type="button"
            onClick={() => inputRef.current?.click()}
            aria-label="写真を追加"
            className="flex aspect-square items-center justify-center rounded-field border border-dashed border-line text-muted hover:bg-primary-soft/40"
          >
            <PlusIcon className="size-5" />
          </button>
        ))}
      </div>
      <p id="photo-note" className="text-[11px] leading-relaxed text-muted">
        1枚10MBまで／jpg・jpeg・png形式。写真を押すとサムネイルに設定できます（1枚目がサムネイル）。
      </p>
      {message && (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      )}
    </fieldset>
  )
}

type SlotProps = {
  item: PhotoItem
  index: number
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  onThumbnail: () => void
  onRemove: () => void
  /** 保存済みの写真（署名付きURL）が読めなかったとき */
  onImageError?: () => void
}

function PhotoSlot({ item, index, menuOpen, onToggleMenu, onCloseMenu, onThumbnail, onRemove, onImageError }: SlotProps) {
  const ref = useRef<HTMLDivElement>(null)
  const isThumbnail = index === 0
  const state = item.status === 'uploading' ? 'アップロード中' : item.status === 'error' ? 'アップロードに失敗しました' : undefined
  const label = `写真${index + 1}${isThumbnail ? '（サムネイル）' : ''}${state ? `（${state}）` : ''}`

  // メニューは Esc・外側のクリックで閉じる。開いたら最初の項目にフォーカスする
  useEffect(() => {
    if (!menuOpen) return
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMenu()
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onCloseMenu()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [menuOpen, onCloseMenu])

  return (
    <div ref={ref} className="relative aspect-square">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={onToggleMenu}
        className={`relative size-full overflow-hidden rounded-field bg-primary-soft ${
          item.status === 'error' ? 'ring-2 ring-danger' : ''
        }`}
      >
        <PhotoImage
          src={item.src}
          alt=""
          className={`size-full ${item.status === 'done' ? '' : 'opacity-40'}`}
          onError={onImageError}
        />
        {isThumbnail && (
          <span className="absolute top-1.5 left-1.5 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-white">
            サムネイル
          </span>
        )}
        {item.status === 'uploading' && (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[10px] font-bold text-ink">
            <span className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
            アップロード中
          </span>
        )}
        {item.status === 'error' && (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-danger-soft/80 px-1 text-[10px] font-bold text-danger">
            <CameraIcon className="size-4" />
            失敗しました
            <span className="font-normal">押して削除</span>
          </span>
        )}
      </button>
      {menuOpen && (
        <div
          role="menu"
          aria-label={`写真${index + 1}の操作`}
          className={`absolute top-full z-10 ${index % 3 === 2 ? 'right-0' : 'left-0'} mt-1 flex w-36 flex-col overflow-hidden rounded-field bg-surface text-xs shadow-card ring-1 ring-line`}
        >
          {!isThumbnail && item.status === 'done' && (
            <button type="button" role="menuitem" onClick={onThumbnail} className="px-3 py-2.5 text-left text-ink hover:bg-primary-soft/50">
              サムネイルにする
            </button>
          )}
          <button type="button" role="menuitem" onClick={onRemove} className="px-3 py-2.5 text-left text-danger hover:bg-danger-soft">
            削除
          </button>
        </div>
      )}
    </div>
  )
}
