import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  confirmUserAttribute,
  fetchAuthSession,
  fetchUserAttributes,
  getCurrentUser,
  sendUserAttributeVerificationCode,
  signOut,
  updatePassword,
  updateUserAttributes,
} from 'aws-amplify/auth'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Profile } from '../api/profile'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

const fetchMock = vi.fn<typeof fetch>()

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** プロフィールを持つ API の代わり。PUT は username を変えて totalCount なしで返す（docs/api.md） */
function fakeServer(profile: Profile, putResponse?: (username: string) => Response) {
  fetchMock.mockImplementation(async (url, init) => {
    if (url !== '/api/profile') return json({ message: 'not found' }, 404)
    if (init?.method === 'PUT') {
      const { username } = JSON.parse(init.body as string) as { username: string }
      if (putResponse) return putResponse(username)
      profile = { ...profile, username }
      return json({ id: profile.id, username, profileImageUrl: profile.profileImageUrl })
    }
    return json(profile)
  })
}

function putCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
}

const taro: Profile = { id: 1, username: 'サウナ太郎', profileImageUrl: null, totalCount: 24 }

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
  vi.mocked(fetchAuthSession).mockResolvedValue({})
  vi.mocked(fetchUserAttributes).mockResolvedValue({ email: 'sauna.taro@example.com' })
})

describe('MyPage', () => {
  it('プロフィール・メールアドレス・総記録数を表示する', async () => {
    fakeServer(taro)
    renderRoute('/mypage')

    expect(await screen.findByLabelText('ユーザー名')).toHaveValue('サウナ太郎')
    expect(await screen.findByLabelText('メールアドレス')).toHaveValue('sauna.taro@example.com')
    expect(screen.getByText('サ', { selector: 'div' })).toBeInTheDocument()
    const total = screen.getByRole('region', { name: '総記録数' })
    expect(within(total).getByText('24')).toBeInTheDocument()
    expect(within(total).getByText('これまでのサ活記録')).toBeInTheDocument()
    // 画像がなければ削除ボタンは出さない
    expect(screen.getByRole('button', { name: '画像を変更' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: '画像を削除' })).not.toBeInTheDocument()
  })

  it('ユーザー名を前後の空白を除いて保存し、表示を変える', async () => {
    fakeServer(taro)
    renderRoute('/mypage')

    const input = await screen.findByLabelText('ユーザー名')
    await userEvent.clear(input)
    await userEvent.type(input, '  ととのい花子 ')
    await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))

    expect(await screen.findByRole('status')).toHaveTextContent('プロフィールを保存しました')
    expect(JSON.parse(putCalls()[0][1]!.body as string)).toEqual({ username: 'ととのい花子' })
    expect(screen.getByText('ととのい花子', { selector: 'p' })).toBeInTheDocument()
    // 総記録数は PUT のレスポンスにないが、表示は残る
    expect(within(screen.getByRole('region', { name: '総記録数' })).getByText('24')).toBeInTheDocument()
  })

  it.each([
    ['空白だけ', '   ', 'ユーザー名を入力してください'],
    ['51文字', 'あ'.repeat(51), 'ユーザー名は50文字以内で入力してください'],
  ])('%sは画面で止めて PUT を送らない', async (_, value, message) => {
    fakeServer(taro)
    renderRoute('/mypage')

    const input = await screen.findByLabelText('ユーザー名')
    await userEvent.clear(input)
    await userEvent.type(input, value)
    await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(putCalls()).toHaveLength(0)
  })

  it('API の 400 の errors.username を欄に表示する', async () => {
    fakeServer(taro, () => json({ message: '入力が正しくありません', errors: { username: 'サーバーのエラー' } }, 400))
    renderRoute('/mypage')

    await userEvent.type(await screen.findByLabelText('ユーザー名'), '次郎')
    await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))

    expect(await screen.findByText('サーバーのエラー')).toBeInTheDocument()
  })

  it('サーバーのエラーはフォームの上に表示する', async () => {
    fakeServer(taro, () => json({ message: 'error' }, 500))
    renderRoute('/mypage')

    await userEvent.type(await screen.findByLabelText('ユーザー名'), '次郎')
    await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('保存できませんでした')
  })

  it('ログアウトするとキャッシュを消して Start 画面へ移動する', async () => {
    fakeServer(taro)
    vi.mocked(signOut).mockImplementation(async () => {
      vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
    })
    const { router, queryClient } = renderRoute('/mypage')
    queryClient.setQueryData(['records', 'list', 'new', 1], { records: [] })
    await screen.findByLabelText('ユーザー名')

    await userEvent.click(screen.getByRole('button', { name: 'ログアウト' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'サウナ日和' })).toBeInTheDocument()
    expect(signOut).toHaveBeenCalledOnce()
    expect(queryClient.getQueryData(['profile'])).toBeUndefined()
    expect(queryClient.getQueryData(['userAttributes'])).toBeUndefined()
    expect(queryClient.getQueryData(['records', 'list', 'new', 1])).toBeUndefined()
    expect(router.state.location.pathname).toBe('/')
  })

  it('左上の戻るで一覧へ戻る', async () => {
    fakeServer(taro)
    const { router } = renderRoute('/mypage')

    await screen.findByLabelText('ユーザー名')
    await userEvent.click(screen.getByRole('link', { name: '戻る' }))

    expect(router.state.location.pathname).toBe('/records')
  })

  describe('プロフィール画像', () => {
    const imageUrl = 'http://s3.test/users/1/profile/a.jpg?X-Amz-Signature=x'

    /** プロフィール画像の API と S3 の代わり。S3 への PUT は resolveS3 を呼ぶまで終わらない */
    function imageServer(initial: Profile) {
      let profile = initial
      let resolveS3: () => void = () => {}
      fetchMock.mockImplementation(async (url, init) => {
        const method = init?.method ?? 'GET'
        if (url === '/api/profile' && method === 'GET') return json(profile)
        if (url === '/api/profile/image/upload-url') {
          return json({ key: 'users/1/profile/a.jpg', uploadUrl: 'http://s3.test/upload' })
        }
        if (url === 'http://s3.test/upload') {
          await new Promise<void>((resolve) => (resolveS3 = resolve))
          return new Response(null, { status: 200 })
        }
        if (url === '/api/profile/image' && method === 'PUT') {
          profile = { ...profile, profileImageUrl: imageUrl }
          return json({ profileImageUrl: imageUrl })
        }
        if (url === '/api/profile/image' && method === 'DELETE') {
          profile = { ...profile, profileImageUrl: null }
          return new Response(null, { status: 204 })
        }
        return json({ message: 'not found' }, 404)
      })
      return { finishS3: () => act(() => resolveS3()) }
    }

    function file(name: string, type: string, size: number) {
      const f = new File(['x'], name, { type })
      Object.defineProperty(f, 'size', { value: size })
      return f
    }

    function calledUrls() {
      return fetchMock.mock.calls.map(([url]) => url)
    }

    it('選んだらすぐアップロードして設定し、アップロード中は進行中の表示を出して保存を押せない', async () => {
      const server = imageServer(taro)
      renderRoute('/mypage')
      await screen.findByLabelText('ユーザー名')

      await userEvent.upload(screen.getByTestId('profile-image-input'), file('a.jpg', 'image/jpeg', 1000))

      expect(await screen.findByText('アップロード中')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'プロフィールを保存' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'プロフィール画像を変更' })).toHaveAttribute('aria-busy', 'true')

      await server.finishS3()

      expect(await screen.findByRole('img', { name: 'プロフィール画像' })).toHaveAttribute('src', imageUrl)
      expect(screen.queryByText('アップロード中')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'プロフィールを保存' })).toBeEnabled()
      const setCall = fetchMock.mock.calls.find(([url, init]) => url === '/api/profile/image' && init?.method === 'PUT')
      expect(JSON.parse(setCall![1]!.body as string)).toEqual({ key: 'users/1/profile/a.jpg' })
      // S3 への PUT は Authorization を付けない
      const s3Call = fetchMock.mock.calls.find(([url]) => url === 'http://s3.test/upload')
      expect(s3Call![1]!.headers).toEqual({ 'Content-Type': 'image/jpeg' })
    })

    it.each([
      ['jpg・png 以外', file('a.gif', 'image/gif', 1000), 'jpg・png形式の画像を選んでください'],
      ['5MB 超', file('big.png', 'image/png', 6 * 1024 * 1024), '5MB以下の画像を選んでください'],
    ])('%sは画面で止めて送らない', async (_, f, message) => {
      imageServer(taro)
      renderRoute('/mypage')
      await screen.findByLabelText('ユーザー名')

      // accept で選べないファイルも、ドラッグなどで渡されうるので確認する
      await userEvent.upload(screen.getByTestId('profile-image-input'), f, { applyAccept: false })

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(calledUrls()).not.toContain('/api/profile/image/upload-url')
    })

    it('確認ダイアログで削除すると頭文字の表示に戻る', async () => {
      imageServer({ ...taro, profileImageUrl: imageUrl })
      renderRoute('/mypage')
      expect(await screen.findByRole('img', { name: 'プロフィール画像' })).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: '画像を削除' }))
      expect(calledUrls().filter((u) => u === '/api/profile/image')).toHaveLength(0)
      await userEvent.click(screen.getByRole('button', { name: 'OK' }))

      expect(await screen.findByText('サ', { selector: 'div' })).toBeInTheDocument()
      expect(screen.queryByRole('img', { name: 'プロフィール画像' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '画像を削除' })).not.toBeInTheDocument()
    })

    it('設定に失敗したらエラーを表示する', async () => {
      fetchMock.mockImplementation(async (url) => {
        if (url === '/api/profile') return json(taro)
        return json({ message: 'error' }, 500)
      })
      renderRoute('/mypage')
      await screen.findByLabelText('ユーザー名')

      await userEvent.upload(screen.getByTestId('profile-image-input'), file('a.png', 'image/png', 1000))

      expect(await screen.findByRole('alert')).toHaveTextContent('画像を設定できませんでした')
      expect(screen.getByText('サ', { selector: 'div' })).toBeInTheDocument()
    })
  })

  describe('メールアドレス変更', () => {
    function cognitoError(name: string) {
      return Object.assign(new Error(name), { name })
    }

    async function changeEmailTo(value: string) {
      const input = await screen.findByLabelText('メールアドレス')
      await screen.findByDisplayValue('sauna.taro@example.com')
      await userEvent.clear(input)
      await userEvent.type(input, value)
      await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))
    }

    beforeEach(() => {
      // 「確認まで元のメールアドレスを有効にする」設定では、確認コードの入力が次の手順になる
      vi.mocked(updateUserAttributes).mockResolvedValue({
        email: { isUpdated: false, nextStep: { updateAttributeStep: 'CONFIRM_ATTRIBUTE_WITH_CODE' } },
      } as Awaited<ReturnType<typeof updateUserAttributes>>)
    })

    it('メールアドレスを変えなければ Cognito を呼ばず、確認コードの欄も出さない', async () => {
      fakeServer(taro)
      renderRoute('/mypage')
      await screen.findByDisplayValue('sauna.taro@example.com')

      await userEvent.click(screen.getByRole('button', { name: 'プロフィールを保存' }))

      expect(await screen.findByRole('status')).toHaveTextContent('プロフィールを保存しました')
      expect(updateUserAttributes).not.toHaveBeenCalled()
      expect(screen.queryByLabelText('確認コード')).not.toBeInTheDocument()
    })

    it('変えたら確認コードの欄を出し、確認できたら新しいメールアドレスを表示する', async () => {
      fakeServer(taro)
      vi.mocked(confirmUserAttribute).mockImplementation(async () => {
        vi.mocked(fetchUserAttributes).mockResolvedValue({ email: 'new@example.com' })
      })
      renderRoute('/mypage')

      await changeEmailTo('new@example.com')

      expect(await screen.findByLabelText('確認コード')).toBeInTheDocument()
      expect(updateUserAttributes).toHaveBeenCalledWith({ userAttributes: { email: 'new@example.com' } })
      expect(putCalls()).toHaveLength(1)
      // 確認が終わるまでカードは元のメールアドレス
      expect(screen.getByText('sauna.taro@example.com', { selector: 'p' })).toBeInTheDocument()

      await userEvent.type(screen.getByLabelText('確認コード'), '123456')
      await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを確認する' }))

      expect(await screen.findByText('メールアドレスを変更しました')).toBeInTheDocument()
      expect(confirmUserAttribute).toHaveBeenCalledWith({ userAttributeKey: 'email', confirmationCode: '123456' })
      expect(screen.getByText('new@example.com', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByLabelText('メールアドレス')).toHaveValue('new@example.com')
      expect(screen.queryByLabelText('確認コード')).not.toBeInTheDocument()
    })

    it('コードを再送信できる', async () => {
      fakeServer(taro)
      vi.mocked(sendUserAttributeVerificationCode).mockResolvedValue({} as never)
      renderRoute('/mypage')

      await changeEmailTo('new@example.com')
      await userEvent.click(await screen.findByRole('button', { name: 'コードを再送信' }))

      expect(await screen.findByText('再送信しました')).toBeInTheDocument()
      expect(sendUserAttributeVerificationCode).toHaveBeenCalledWith({ userAttributeKey: 'email' })
    })

    it('形式が正しくなければ Cognito を呼ばない', async () => {
      fakeServer(taro)
      renderRoute('/mypage')

      await changeEmailTo('not-an-email')

      expect(await screen.findByText('メールアドレスの形式が正しくありません')).toBeInTheDocument()
      expect(updateUserAttributes).not.toHaveBeenCalled()
      expect(putCalls()).toHaveLength(0)
    })

    it.each([
      ['AliasExistsException', 'このメールアドレスはすでに使われています'],
      ['LimitExceededException', '送信回数の上限に達しました'],
    ])('変更の %s を日本語で表示する', async (name, message) => {
      fakeServer(taro)
      vi.mocked(updateUserAttributes).mockRejectedValue(cognitoError(name))
      renderRoute('/mypage')

      await changeEmailTo('used@example.com')

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.queryByLabelText('確認コード')).not.toBeInTheDocument()
    })

    it.each([
      ['CodeMismatchException', '確認コードが正しくありません'],
      ['ExpiredCodeException', '確認コードの有効期限が切れています'],
      ['LimitExceededException', '送信回数の上限に達しました'],
    ])('確認の %s を日本語で表示する', async (name, message) => {
      fakeServer(taro)
      vi.mocked(confirmUserAttribute).mockRejectedValue(cognitoError(name))
      renderRoute('/mypage')

      await changeEmailTo('new@example.com')
      await userEvent.type(await screen.findByLabelText('確認コード'), '000000')
      await userEvent.click(screen.getByRole('button', { name: 'メールアドレスを確認する' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByText('sauna.taro@example.com', { selector: 'p' })).toBeInTheDocument()
    })
  })

  describe('パスワード変更', () => {
    async function fillPasswords(oldPassword: string, newPassword: string, confirm: string) {
      await userEvent.type(await screen.findByLabelText('現在のパスワード'), oldPassword)
      await userEvent.type(screen.getByLabelText('新しいパスワード'), newPassword)
      await userEvent.type(screen.getByLabelText('新しいパスワード（確認用）'), confirm)
      await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更する' }))
    }

    it('成功したら入力欄を空にして結果を表示する', async () => {
      fakeServer(taro)
      vi.mocked(updatePassword).mockResolvedValue()
      renderRoute('/mypage')

      await fillPasswords('oldpass123', 'newpass123', 'newpass123')

      expect(await screen.findByText('パスワードを変更しました')).toBeInTheDocument()
      expect(updatePassword).toHaveBeenCalledWith({ oldPassword: 'oldpass123', newPassword: 'newpass123' })
      expect(screen.getByLabelText('現在のパスワード')).toHaveValue('')
      expect(screen.getByLabelText('新しいパスワード')).toHaveValue('')
      expect(screen.getByLabelText('新しいパスワード（確認用）')).toHaveValue('')
    })

    it('確認用が一致しなければ Cognito を呼ばない', async () => {
      fakeServer(taro)
      renderRoute('/mypage')

      await fillPasswords('oldpass123', 'newpass123', 'newpass999')

      expect(await screen.findByText('パスワードが一致しません')).toBeInTheDocument()
      expect(updatePassword).not.toHaveBeenCalled()
    })

    it.each([
      ['1990-05-20', '生年月日などの日付を含むパスワードは使えません'],
      ['sauna.taro!x', 'メールアドレスやユーザー名を含むパスワードは使えません'],
      ['サウナ太郎です。', 'メールアドレスやユーザー名を含むパスワードは使えません'],
    ])('推測されやすい新しいパスワード（%s）なら Cognito を呼ばない', async (newPassword, message) => {
      fakeServer(taro)
      renderRoute('/mypage')
      // ユーザー名・メールアドレスを読み込んでから入力する
      await screen.findByText('sauna.taro@example.com', { selector: 'p' })

      await fillPasswords('oldpass123', newPassword, newPassword)

      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(updatePassword).not.toHaveBeenCalled()
    })

    it.each([
      ['NotAuthorizedException', '現在のパスワードが違います'],
      ['InvalidPasswordException', 'パスワードは8文字以上で入力してください'],
      ['LimitExceededException', '送信回数の上限に達しました'],
    ])('%s を日本語で表示し、入力は残す', async (name, message) => {
      fakeServer(taro)
      vi.mocked(updatePassword).mockRejectedValue(Object.assign(new Error(name), { name }))
      renderRoute('/mypage')

      await fillPasswords('wrongpass', 'newpass123', 'newpass123')

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByLabelText('現在のパスワード')).toHaveValue('wrongpass')
    })
  })
})
