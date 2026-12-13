import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fetchAuthSession, getCurrentUser } from 'aws-amplify/auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaunaRecord } from '../api/records'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

const fetchMock = vi.fn<typeof fetch>()

const created: SaunaRecord = {
  id: 42,
  saunaName: '森のサウナ湯屋',
  visitDay: '2026-12-13',
  photos: [],
  saunaRoom: 3,
  coldBath: 3,
  relaxationArea: 3,
  overallScore: 4.5,
  favorite: true,
  feedback: '整った',
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function sentBody() {
  const call = fetchMock.mock.calls.find(([url, init]) => url === '/api/sauna-records' && init?.method === 'POST')
  return JSON.parse(call?.[1]?.body as string) as Record<string, unknown>
}

async function openForm(path = '/records/new') {
  const result = renderRoute(path)
  await screen.findByRole('heading', { name: 'サウナ記録を作成' })
  return result
}

describe('RecordForm（作成）', () => {
  beforeEach(() => {
    // 2026-12-12T15:30Z は日本時間で 12/13 0:30（UTC ではまだ 12/12）
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T15:30:00Z'))
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(fetchAuthSession).mockResolvedValue({})
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('初期値は 訪問日=今日（日本時間）、評価=3.0、お気に入り=オフ', async () => {
    await openForm()

    expect(screen.getByLabelText('サウナ施設名')).toHaveValue('')
    expect(screen.getByLabelText('訪問日')).toHaveValue('2026-12-13')
    for (const label of ['サウナ室評価', '水風呂評価', '休憩スペース評価', '総合評価']) {
      expect(screen.getByRole('slider', { name: label })).toHaveValue('3')
    }
    expect(screen.getByRole('button', { name: 'お気に入りに登録' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('投稿すると POST して /records/{id} へ移動し、内容を表示する', async () => {
    fetchMock.mockResolvedValue(json(201, created))
    const { router } = await openForm()

    await userEvent.type(screen.getByLabelText('サウナ施設名'), '森のサウナ湯屋')
    fireEvent.change(screen.getByRole('slider', { name: '総合評価' }), { target: { value: '4.5' } })
    await userEvent.click(screen.getByRole('button', { name: 'お気に入りに登録' }))
    await userEvent.type(screen.getByLabelText('感想（最大500文字）'), '整った')
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }))

    expect(await screen.findByRole('heading', { name: '森のサウナ湯屋' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/records/42')
    expect(sentBody()).toEqual({
      saunaName: '森のサウナ湯屋',
      visitDay: '2026-12-13',
      photoIds: [],
      saunaRoom: 3,
      coldBath: 3,
      relaxationArea: 3,
      overallScore: 4.5,
      favorite: true,
      feedback: '整った',
    })
  })

  it('API の入力エラー（400）を項目ごとに表示する', async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        message: '入力内容に誤りがあります',
        errors: { saunaName: '施設名は100文字以内で入力してください', overallScore: '評価は1.0〜5.0で入力してください' },
      }),
    )
    const { router } = await openForm()

    await userEvent.type(screen.getByLabelText('サウナ施設名'), 'サウナ')
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }))

    await waitFor(() =>
      expect(screen.getByLabelText('サウナ施設名')).toHaveAccessibleDescription('施設名は100文字以内で入力してください'),
    )
    expect(screen.getByRole('slider', { name: '総合評価' })).toHaveAccessibleDescription('評価は1.0〜5.0で入力してください')
    expect(router.state.location.pathname).toBe('/records/new')
  })

  it('400 以外のエラーはフォーム全体に表示する', async () => {
    fetchMock.mockResolvedValue(json(500, { message: 'サーバーでエラーが発生しました' }))
    await openForm()

    await userEvent.type(screen.getByLabelText('サウナ施設名'), 'サウナ')
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('投稿できませんでした')
  })

  it('画面でのチェック: 施設名なし・101文字、未来日、感想501文字は送信しない', async () => {
    await openForm()

    fireEvent.change(screen.getByLabelText('訪問日'), { target: { value: '2026-12-14' } })
    fireEvent.change(screen.getByLabelText('感想（最大500文字）'), { target: { value: 'あ'.repeat(501) } })
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }))

    expect(screen.getByLabelText('サウナ施設名')).toHaveAccessibleDescription('施設名を入力してください')
    expect(screen.getByLabelText('訪問日')).toHaveAccessibleDescription('未来の日付は選べません')
    expect(screen.getByLabelText('感想（最大500文字）')).toHaveAccessibleDescription('感想は500文字以内で入力してください')
    expect(screen.getByText('501/500')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('サウナ施設名'), { target: { value: 'あ'.repeat(101) } })
    await userEvent.click(screen.getByRole('button', { name: '投稿する' }))
    expect(screen.getByLabelText('サウナ施設名')).toHaveAccessibleDescription('施設名は100文字以内で入力してください')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('× で前の画面に戻る', async () => {
    const { router } = renderRoute('/records')
    await screen.findByRole('heading', { name: 'サウナ記録一覧' })
    await router.navigate('/records/new')
    await screen.findByRole('heading', { name: 'サウナ記録を作成' })

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/records'))
  })

  it('戻る履歴がなければ × で /records へ移動する', async () => {
    const { router } = await openForm()

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/records'))
  })
})

describe('RecordForm（編集）', () => {
  const saved: SaunaRecord = {
    id: 7,
    saunaName: '森のサウナ湯屋',
    visitDay: '2026-09-20',
    photos: [],
    saunaRoom: 4.5,
    coldBath: 4.8,
    relaxationArea: 4.3,
    overallScore: 4.6,
    favorite: true,
    feedback: '薪ストーブの香りが最高',
  }

  function putBody() {
    const call = fetchMock.mock.calls.find(([url, init]) => url === '/api/sauna-records/7' && init?.method === 'PUT')
    return JSON.parse(call?.[1]?.body as string) as Record<string, unknown>
  }

  async function openEdit(path = '/records/7/edit') {
    const result = renderRoute(path)
    await screen.findByRole('heading', { name: 'サウナ記録を編集' })
    await screen.findByDisplayValue('森のサウナ湯屋')
    return result
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T15:30:00Z'))
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(fetchAuthSession).mockResolvedValue({})
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (url, init) => {
      if (url === '/api/sauna-records/7' && init?.method === 'PUT') {
        return json(200, { ...saved, ...(JSON.parse(init.body as string) as object), id: 7 })
      }
      if (url === '/api/sauna-records/7') return json(200, saved)
      return json(200, { records: [], page: 1, size: 6, totalElements: 0, totalPages: 0 })
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('保存されている内容を初期値にし、見出しは「サウナ記録を編集」、ボタンは「更新する」', async () => {
    await openEdit()

    expect(screen.getByLabelText('訪問日')).toHaveValue('2026-09-20')
    expect(screen.getByRole('slider', { name: 'サウナ室評価' })).toHaveValue('4.5')
    expect(screen.getByRole('slider', { name: '総合評価' })).toHaveValue('4.6')
    expect(screen.getByRole('button', { name: 'お気に入りに登録' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('感想（最大500文字）')).toHaveValue('薪ストーブの香りが最高')
    expect(screen.getByRole('button', { name: '更新する' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '投稿する' })).not.toBeInTheDocument()
  })

  it('更新すると PUT して /records/{id} へ移動し、新しい内容を表示する', async () => {
    const { router } = await openEdit()

    const name = screen.getByLabelText('サウナ施設名')
    await userEvent.clear(name)
    await userEvent.type(name, '湖畔のサウナ')
    await userEvent.click(screen.getByRole('button', { name: 'お気に入りに登録' }))
    await userEvent.clear(screen.getByLabelText('感想（最大500文字）'))
    await userEvent.click(screen.getByRole('button', { name: '更新する' }))

    expect(await screen.findByRole('heading', { name: '湖畔のサウナ' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/records/7')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(putBody()).toEqual({
      saunaName: '湖畔のサウナ',
      visitDay: '2026-09-20',
      photoIds: [],
      saunaRoom: 4.5,
      coldBath: 4.8,
      relaxationArea: 4.3,
      overallScore: 4.6,
      favorite: false,
      feedback: '',
    })
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })

  it('API の入力エラー（400）を項目ごとに表示する', async () => {
    await openEdit()
    fetchMock.mockResolvedValueOnce(
      json(400, { message: '入力内容に誤りがあります', errors: { saunaName: '施設名は100文字以内で入力してください' } }),
    )

    await userEvent.click(screen.getByRole('button', { name: '更新する' }))

    expect(await screen.findByText('施設名は100文字以内で入力してください')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'サウナ記録を編集' })).toBeInTheDocument()
  })

  it('画面でのチェックに引っかかれば送信しない', async () => {
    await openEdit()

    await userEvent.clear(screen.getByLabelText('サウナ施設名'))
    await userEvent.click(screen.getByRole('button', { name: '更新する' }))

    expect(await screen.findByText('施設名を入力してください')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('他人の記録・存在しない記録（404）は「記録が見つかりません」', async () => {
    fetchMock.mockResolvedValue(json(404, { message: '記録が見つかりません' }))
    renderRoute('/records/99/edit')

    expect(await screen.findByRole('heading', { name: '記録が見つかりません' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '更新する' })).not.toBeInTheDocument()
  })

  it('id が数字でなければ API を呼ばずに「記録が見つかりません」', async () => {
    renderRoute('/records/abc/edit')

    expect(await screen.findByRole('heading', { name: '記録が見つかりません' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/sauna-records/'))).toBe(false)
  })

  it('× で前の画面（一覧）に戻り、保存しない', async () => {
    const { router } = renderRoute('/records')
    await screen.findByRole('heading', { name: 'サウナ記録一覧' })
    await router.navigate('/records/7/edit')
    await screen.findByDisplayValue('森のサウナ湯屋')
    await userEvent.type(screen.getByLabelText('サウナ施設名'), '（変更）')

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/records'))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('戻る履歴がなければ × で /records/{id} へ移動する', async () => {
    const { router } = await openEdit()

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/records/7'))
  })
})

describe('RecordForm（写真）', () => {
  const S3 = 'http://localhost:9000/sauna-photos'
  let failPutFor: string | undefined
  let nextPhotoId = 101
  const user = userEvent.setup({ applyAccept: false })

  const savedWithPhotos: SaunaRecord = {
    id: 7,
    saunaName: '森のサウナ湯屋',
    visitDay: '2026-09-20',
    photos: [
      { id: 1, url: `${S3}/users/1/photos/a.jpg?X-Amz-Signature=a` },
      { id: 2, url: `${S3}/users/1/photos/b.jpg?X-Amz-Signature=b` },
    ],
    saunaRoom: 4.5,
    coldBath: 4.8,
    relaxationArea: 4.3,
    overallScore: 4.6,
    favorite: false,
    feedback: null,
  }

  function file(name: string, type = 'image/jpeg', size?: number) {
    const f = new File(['x'], name, { type })
    if (size !== undefined) Object.defineProperty(f, 'size', { value: size })
    return f
  }

  function calls(method: string, match: (url: string) => boolean) {
    return fetchMock.mock.calls.filter(([url, init]) => init?.method === method && match(String(url)))
  }

  function sentRecord(method: 'POST' | 'PUT') {
    const [call] = calls(method, (url) => url.startsWith('/api/sauna-records'))
    return JSON.parse(call[1]?.body as string) as { photoIds: number[] }
  }

  /** 枠の画像（alt="" の装飾なのでロールでは取れない） */
  function imageIn(slot: HTMLElement) {
    return slot.querySelector('img')
  }

  async function pick(...files: File[]) {
    await user.upload(screen.getByLabelText('写真を選ぶ'), files)
  }

  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(fetchAuthSession).mockResolvedValue({
      tokens: { accessToken: { toString: () => 'access-token' } },
    } as Awaited<ReturnType<typeof fetchAuthSession>>)
    // jsdom には createObjectURL がない
    Object.assign(URL, {
      createObjectURL: vi.fn((f: File) => `blob:${f.name}`),
      revokeObjectURL: vi.fn(),
    })
    failPutFor = undefined
    nextPhotoId = 101
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/photos/upload-url' && method === 'POST') {
        const id = nextPhotoId++
        return json(201, { photoId: id, uploadUrl: `${S3}/users/1/photos/${id}.jpg?X-Amz-Signature=s` })
      }
      if (url.startsWith(S3) && method === 'PUT') {
        if (failPutFor && url.includes(failPutFor)) return new Response(null, { status: 403 })
        return new Response(null, { status: 200 })
      }
      if (/^\/api\/photos\/\d+\/complete$/.test(url) && method === 'POST') return new Response(null, { status: 204 })
      if (url === '/api/sauna-records' && method === 'POST') {
        const body = JSON.parse(init?.body as string) as { photoIds: number[] }
        return json(201, { ...created, photos: body.photoIds.map((id) => ({ id, url: `${S3}/${id}` })) })
      }
      if (url === '/api/sauna-records/7' && method === 'PUT') {
        const body = JSON.parse(init?.body as string) as { photoIds: number[] }
        return json(200, { ...savedWithPhotos, photos: body.photoIds.map((id) => ({ id, url: `${S3}/${id}` })) })
      }
      if (url === '/api/sauna-records/7') return json(200, savedWithPhotos)
      return json(404, { message: '見つかりません' })
    })
  })

  it('3枚選ぶと 1枚ずつ upload-url → S3 へ PUT → complete し、投稿の photoIds は選んだ順', async () => {
    await openForm()
    await user.type(screen.getByLabelText('サウナ施設名'), '森のサウナ湯屋')

    await pick(file('a.jpg'), file('b.png', 'image/png'), file('c.jpg'))

    await waitFor(() => expect(calls('POST', (url) => url.endsWith('/complete'))).toHaveLength(3))
    // upload-url は形式とサイズを送る。Authorization を付ける
    const [first] = calls('POST', (url) => url === '/api/photos/upload-url')
    expect(JSON.parse(first[1]?.body as string)).toEqual({ contentType: 'image/jpeg', size: 1 })
    expect(new Headers(first[1]?.headers).get('Authorization')).toBe('Bearer access-token')
    // S3 への PUT は Content-Type だけで、Authorization は付けない
    const puts = calls('PUT', (url) => url.startsWith(S3))
    expect(puts).toHaveLength(3)
    expect(puts[1][1]?.headers).toEqual({ 'Content-Type': 'image/png' })
    expect(new Headers(puts[1][1]?.headers).has('Authorization')).toBe(false)

    expect(screen.getByRole('button', { name: '写真1（サムネイル）' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '写真を追加' })).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: '投稿する' }))
    await screen.findByRole('heading', { name: '森のサウナ湯屋' })
    expect(sentRecord('POST').photoIds).toEqual([101, 102, 103])
  })

  it('アップロード中は枠に「アップロード中」を出し、投稿ボタンを押せない', async () => {
    let release: () => void = () => {}
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input, init) => {
      if (String(input).startsWith(S3)) {
        return new Promise((resolve) => {
          release = () => resolve(new Response(null, { status: 200 }))
        })
      }
      return original(input, init)
    })
    await openForm()

    await pick(file('a.jpg'))

    expect(await screen.findByRole('button', { name: '写真1（サムネイル）（アップロード中）' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '写真をアップロード中…' })).toBeDisabled()

    release()
    expect(await screen.findByRole('button', { name: '投稿する' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '写真1（サムネイル）' })).toBeInTheDocument()
  })

  it('HEIC や 10MB を超える写真は送らずにエラーを出す', async () => {
    await openForm()

    await pick(file('IMG_0001.HEIC', 'image/heic'))
    expect(screen.getByRole('alert')).toHaveTextContent('jpg か png の写真を選んでください')

    await pick(file('big.jpg', 'image/jpeg', 11 * 1024 * 1024))
    expect(screen.getByRole('alert')).toHaveTextContent('10MB以下の写真を選んでください')

    // ちょうど 10MB は選べる
    await pick(file('just.jpg', 'image/jpeg', 10 * 1024 * 1024))
    await waitFor(() => expect(calls('POST', (url) => url.endsWith('/complete'))).toHaveLength(1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(calls('POST', (url) => url === '/api/photos/upload-url')).toHaveLength(1)
  })

  it('5枚を超える分は追加しない', async () => {
    await openForm()

    await pick(file('1.jpg'), file('2.jpg'), file('3.jpg'), file('4.jpg'), file('5.jpg'), file('6.jpg'))

    expect(screen.getByRole('alert')).toHaveTextContent('写真は最大5枚までです')
    expect(screen.queryByRole('button', { name: '写真を追加' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^写真5/ })).toBeInTheDocument()
    expect(calls('POST', (url) => url === '/api/photos/upload-url')).toHaveLength(5)
  })

  it('アップロードに失敗した写真は枠にエラーを出し、削除でき、photoIds に入らない', async () => {
    failPutFor = '/102.jpg'
    await openForm()
    await user.type(screen.getByLabelText('サウナ施設名'), '森のサウナ湯屋')

    await pick(file('a.jpg'), file('b.jpg'))

    const failed = await screen.findByRole('button', { name: '写真2（アップロードに失敗しました）' })
    expect(calls('POST', (url) => url === '/api/photos/102/complete')).toHaveLength(0)
    await user.click(failed)
    const menu = screen.getByRole('menu', { name: '写真2の操作' })
    expect(within(menu).queryByRole('menuitem', { name: 'サムネイルにする' })).not.toBeInTheDocument()
    await user.click(within(menu).getByRole('menuitem', { name: '削除' }))

    expect(screen.queryByRole('button', { name: /^写真2/ })).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:b.jpg')
    await user.click(screen.getByRole('button', { name: '投稿する' }))
    await screen.findByRole('heading', { name: '森のサウナ湯屋' })
    expect(sentRecord('POST').photoIds).toEqual([101])
  })

  it('「サムネイルにする」で先頭に移り、「削除」では API を呼ばない', async () => {
    await openForm()
    await user.type(screen.getByLabelText('サウナ施設名'), '森のサウナ湯屋')
    await pick(file('a.jpg'), file('b.jpg'), file('c.jpg'))
    await waitFor(() => expect(calls('POST', (url) => url.endsWith('/complete'))).toHaveLength(3))

    // 3枚目（c）をサムネイルに
    await user.click(screen.getByRole('button', { name: '写真3' }))
    await user.click(screen.getByRole('menuitem', { name: 'サムネイルにする' }))
    expect(imageIn(screen.getByRole('button', { name: '写真1（サムネイル）' }))).toHaveAttribute(
      'src',
      'blob:c.jpg',
    )
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    // 2枚目（a）を削除
    const before = fetchMock.mock.calls.length
    await user.click(screen.getByRole('button', { name: '写真2' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    expect(fetchMock.mock.calls.length).toBe(before)

    await user.click(screen.getByRole('button', { name: '投稿する' }))
    await screen.findByRole('heading', { name: '森のサウナ湯屋' })
    expect(sentRecord('POST').photoIds).toEqual([103, 102])
  })

  it('メニューは Esc で閉じ、先頭の写真には「サムネイルにする」を出さない', async () => {
    await openForm()
    await pick(file('a.jpg'))
    await waitFor(() => expect(calls('POST', (url) => url.endsWith('/complete'))).toHaveLength(1))

    await user.click(screen.getByRole('button', { name: '写真1（サムネイル）' }))
    expect(screen.getByRole('menuitem', { name: '削除' })).toHaveFocus()
    expect(screen.queryByRole('menuitem', { name: 'サムネイルにする' })).not.toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('API の 400（photoIds）を写真欄に表示する', async () => {
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input, init) =>
      String(input) === '/api/sauna-records' && init?.method === 'POST'
        ? Promise.resolve(json(400, { message: '入力内容に誤りがあります', errors: { photoIds: '選べない写真が含まれています' } }))
        : original(input, init),
    )
    await openForm()
    await user.type(screen.getByLabelText('サウナ施設名'), '森のサウナ湯屋')

    await user.click(screen.getByRole('button', { name: '投稿する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('選べない写真が含まれています')
  })

  describe('編集', () => {
    async function openEditWithPhotos() {
      const result = renderRoute('/records/7/edit')
      await screen.findByDisplayValue('森のサウナ湯屋')
      return result
    }

    it('保存済みの写真を署名付きURLで表示する', async () => {
      await openEditWithPhotos()

      const thumbnail = screen.getByRole('button', { name: '写真1（サムネイル）' })
      expect(imageIn(thumbnail)).toHaveAttribute('src', savedWithPhotos.photos[0].url)
      expect(imageIn(screen.getByRole('button', { name: '写真2' }))).toHaveAttribute(
        'src',
        savedWithPhotos.photos[1].url,
      )
      expect(screen.getAllByRole('button', { name: '写真を追加' })).toHaveLength(3)
    })

    it('保存済みの写真が読めず、取得から時間がたっていれば URL だけ取り直す（入力中の内容は残る）', async () => {
      await openEditWithPhotos()
      await user.type(screen.getByLabelText('サウナ施設名'), '２')
      const original = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation((input, init) =>
        String(input) === '/api/sauna-records/7' && !init?.method
          ? Promise.resolve(
              json(200, {
                ...savedWithPhotos,
                photos: [
                  { id: 1, url: `${S3}/a.jpg?new` },
                  { id: 2, url: `${S3}/b.jpg?new` },
                ],
              }),
            )
          : original(input, init),
      )

      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60 * 1000)
      try {
        fireEvent.error(imageIn(screen.getByRole('button', { name: '写真1（サムネイル）' }))!)
        await waitFor(() =>
          expect(imageIn(screen.getByRole('button', { name: '写真1（サムネイル）' }))).toHaveAttribute(
            'src',
            `${S3}/a.jpg?new`,
          ),
        )
      } finally {
        now.mockRestore()
      }
      expect(imageIn(screen.getByRole('button', { name: '写真2' }))).toHaveAttribute('src', `${S3}/b.jpg?new`)
      expect(screen.getByLabelText('サウナ施設名')).toHaveValue('森のサウナ湯屋２')
    })

    it('取得したばかりの写真が読めなければ、取り直さずにプレースホルダーを出す', async () => {
      await openEditWithPhotos()
      const before = fetchMock.mock.calls.length

      fireEvent.error(imageIn(screen.getByRole('button', { name: '写真1（サムネイル）' }))!)

      expect(await screen.findByRole('img', { name: '写真を表示できません' })).toBeInTheDocument()
      expect(fetchMock.mock.calls.length).toBe(before)
    })

    it('何も変えずに更新しても、写真は消えない（photoIds はそのまま）', async () => {
      await openEditWithPhotos()

      await user.click(screen.getByRole('button', { name: '更新する' }))

      await screen.findByRole('heading', { name: '森のサウナ湯屋' })
      expect(sentRecord('PUT').photoIds).toEqual([1, 2])
      expect(calls('POST', (url) => url.startsWith('/api/photos'))).toHaveLength(0)
    })

    it('2枚目をサムネイルにして更新すると photoIds の順が変わる', async () => {
      await openEditWithPhotos()

      await user.click(screen.getByRole('button', { name: '写真2' }))
      await user.click(screen.getByRole('menuitem', { name: 'サムネイルにする' }))
      await user.click(screen.getByRole('button', { name: '更新する' }))

      await screen.findByRole('heading', { name: '森のサウナ湯屋' })
      expect(sentRecord('PUT').photoIds).toEqual([2, 1])
    })

    it('写真を追加して更新すると、保存済みの写真の後ろに付く', async () => {
      await openEditWithPhotos()

      await pick(file('new.jpg'))
      await waitFor(() => expect(screen.getByRole('button', { name: '更新する' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: '更新する' }))

      await screen.findByRole('heading', { name: '森のサウナ湯屋' })
      expect(sentRecord('PUT').photoIds).toEqual([1, 2, 101])
    })
  })
})
