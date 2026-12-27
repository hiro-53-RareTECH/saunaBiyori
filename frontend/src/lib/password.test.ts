import { describe, expect, it } from 'vitest'
import { validateNewPassword } from './password'

describe('validateNewPassword', () => {
  it('8文字未満は断る', () => {
    expect(validateNewPassword('aB3$xyz')).toBe('パスワードは8文字以上で入力してください')
  })

  it.each(['19900101', 'taro20010228x', '1990-01-01', 'me1990/1/1', 'hoge1985.12.31'])(
    '日付を含むものは断る: %s',
    (password) => {
      expect(validateNewPassword(password)).toBe('生年月日などの日付を含むパスワードは使えません')
    },
  )

  it('ありえない日付は日付として扱わない', () => {
    expect(validateNewPassword('kx19901332mz')).toBeUndefined()
    expect(validateNewPassword('kx20230229mz')).toBeUndefined()
  })

  it.each(['aaaaaaaa', 'abababab', '12341234', '12345678', '87654321', 'abcdefgh', 'qwertyui', 'ASDFGHJK'])(
    'くり返し・連続した並びは断る: %s',
    (password) => {
      expect(validateNewPassword(password)).toBe('同じ文字のくり返しや連続した文字の並びは使えません')
    },
  )

  it.each(['password', 'Password123', 'p@ssw0rd!', 'qwerty12', 'iloveyou', 'abcd1234', 'sauna2026!'])(
    'よく使われるものは断る: %s',
    (password) => {
      expect(validateNewPassword(password)).toBe('よく使われていて推測されやすいパスワードは使えません')
    },
  )

  it('メールアドレスの @ より前・ユーザー名を含むものは断る', () => {
    const message = 'メールアドレスやユーザー名を含むパスワードは使えません'
    expect(validateNewPassword('Hanako-xyz9', { email: 'hanako@example.com' })).toBe(message)
    expect(validateNewPassword('xyzSaunaTaro9', { username: 'saunataro' })).toBe(message)
    // 短すぎる名前は含んでいても断らない
    expect(validateNewPassword('ab-mountain7', { username: 'ab' })).toBeUndefined()
  })

  it('推測されにくいものは通す', () => {
    expect(validateNewPassword('totonou-mizuburo7')).toBeUndefined()
    expect(validateNewPassword('z8302746')).toBeUndefined()
    expect(validateNewPassword('Kx9#mQ2!w', { email: 'hanako@example.com', username: 'hanako' })).toBeUndefined()
  })
})
