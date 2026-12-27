/**
 * 新しいパスワードの入力チェック（新規登録・パスワード再設定・パスワード変更で共通。docs/decisions.md #64）。
 * Cognito は8文字以上だけを要求する（#35）ので、推測されやすいものは画面で断る。
 */

/** よく使われるパスワード（小文字で比べる。末尾の数字・記号を外したものとも比べる） */
const COMMON_PASSWORDS = new Set([
  'password',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'qwerty',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'iloveyou',
  'letmein',
  'welcome',
  'admin',
  'administrator',
  'monkey',
  'dragon',
  'baseball',
  'football',
  'sunshine',
  'princess',
  'superman',
  'starwars',
  'trustno1',
  'abc',
  'sauna',
  'saunabiyori',
])

/** キーボードの並び・数字の並び（この一部分だけのパスワードは断る） */
const SEQUENCES = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'abcdefghijklmnopqrstuvwxyz']

function isValidDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** 生年月日などの日付を含むか（19900101・1990-01-01・1990/1/1・1990.01.01） */
function containsDate(password: string): boolean {
  for (const m of password.matchAll(/(?=((?:19|20)\d{2})(\d{2})(\d{2}))/g)) {
    if (isValidDate(Number(m[1]), Number(m[2]), Number(m[3]))) return true
  }
  for (const m of password.matchAll(/((?:19|20)\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/g)) {
    if (isValidDate(Number(m[1]), Number(m[2]), Number(m[3]))) return true
  }
  return false
}

/** 1〜4文字のくり返しだけでできているか（aaaaaaaa・abababab・12341234） */
function isRepeated(password: string): boolean {
  for (let len = 1; len <= 4 && len < password.length; len++) {
    const unit = password.slice(0, len)
    if (unit.repeat(Math.ceil(password.length / len)).slice(0, password.length) === password) return true
  }
  return false
}

/** 連続した文字の並びか（12345678・87654321・abcdefgh・qwertyui） */
function isSequence(password: string): boolean {
  const lower = password.toLowerCase()
  const reversed = [...lower].reverse().join('')
  return SEQUENCES.some((seq) => seq.includes(lower) || seq.includes(reversed))
}

function isCommon(password: string): boolean {
  const lower = password.toLowerCase()
  const base = lower.replace(/[\d\W_]+$/, '')
  // password123・qwerty!!・abcd1234 のように、よくある語や並びの後ろに数字・記号を足しただけのもの
  return COMMON_PASSWORDS.has(lower) || COMMON_PASSWORDS.has(base) || (base.length >= 4 && isSequence(base))
}

type Context = {
  /** メールアドレス（@ より前を含むパスワードは断る） */
  email?: string
  /** ユーザー名（含むパスワードは断る） */
  username?: string
}

/** 新しいパスワードのエラーメッセージ。問題なければ undefined */
export function validateNewPassword(password: string, context: Context = {}): string | undefined {
  if (password.length < 8) return 'パスワードは8文字以上で入力してください'
  if (containsDate(password)) return '生年月日などの日付を含むパスワードは使えません'
  if (isRepeated(password) || isSequence(password)) return '同じ文字のくり返しや連続した文字の並びは使えません'
  if (isCommon(password)) return 'よく使われていて推測されやすいパスワードは使えません'
  const lower = password.toLowerCase()
  const words = [context.email?.trim().split('@')[0], context.username?.trim()]
  if (words.some((w) => w !== undefined && w.length >= 3 && lower.includes(w.toLowerCase()))) {
    return 'メールアドレスやユーザー名を含むパスワードは使えません'
  }
  return undefined
}
