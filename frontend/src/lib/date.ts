/**
 * 日付の判定は日本時間で行う（API の「未来日は不可」も日本時間。docs/decisions.md #51）。
 * 端末のタイムゾーンが日本以外でも同じ結果になるよう、Intl で Asia/Tokyo を指定する。
 */
const tokyoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** 日本時間の今日（YYYY-MM-DD） */
export function todayInTokyo(now: Date = new Date()): string {
  return tokyoDate.format(now)
}

/** YYYY-MM-DD → YYYY.MM.DD（画面の表示用） */
export function formatVisitDay(day: string): string {
  return day.replaceAll('-', '.')
}
