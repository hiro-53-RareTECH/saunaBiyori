import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fetchAuthSession, fetchUserAttributes, getCurrentUser, signOut } from 'aws-amplify/auth'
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
    expect(screen.getByLabelText('メールアドレス')).toHaveAttribute('readonly')
    expect(screen.getByText('サ', { selector: 'div' })).toBeInTheDocument()
    const total = screen.getByRole('region', { name: '総記録数' })
    expect(within(total).getByText('24')).toBeInTheDocument()
    expect(within(total).getByText('これまでのサ活記録')).toBeInTheDocument()
    // 画像がなければ削除ボタンは出さない。4-3 の機能は表示だけ
    expect(screen.getByRole('button', { name: '画像を変更' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: '画像を削除' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'パスワードを変更する' })).toBeDisabled()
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
})
