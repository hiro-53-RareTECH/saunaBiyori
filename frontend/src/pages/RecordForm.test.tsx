import { fireEvent, screen, waitFor } from '@testing-library/react'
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

  it('写真の追加は準備中で、押せない', async () => {
    await openForm()

    expect(screen.getByText(/写真の追加は準備中です/)).toBeInTheDocument()
    for (const button of screen.getAllByRole('button', { name: '写真を追加（準備中）' })) {
      expect(button).toBeDisabled()
    }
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
