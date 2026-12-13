import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fetchAuthSession, getCurrentUser } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaunaRecord } from '../api/records'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

const fetchMock = vi.fn<typeof fetch>()

const record: SaunaRecord = {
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

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('RecordDetail', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(fetchAuthSession).mockResolvedValue({})
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })

  it('記録の内容を表示する（写真がなければプレースホルダー）', async () => {
    fetchMock.mockResolvedValue(json(200, record))
    renderRoute('/records/7')

    expect(await screen.findByRole('heading', { name: '森のサウナ湯屋' })).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/sauna-records/7')
    expect(screen.getByText('2026.09.20 訪問')).toBeInTheDocument()
    expect(screen.getByLabelText('総合評価 4.6')).toBeInTheDocument()
    expect(screen.getByText('4.5')).toBeInTheDocument()
    expect(screen.getByText('4.8')).toBeInTheDocument()
    expect(screen.getByText('4.3')).toBeInTheDocument()
    expect(screen.getByText('薪ストーブの香りが最高')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '写真はありません' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'お気に入り登録済み' })).toBeInTheDocument()
  })

  it('お気に入りでなく感想がなければ、ハートは未登録・感想の欄は出さない', async () => {
    fetchMock.mockResolvedValue(json(200, { ...record, favorite: false, feedback: null }))
    renderRoute('/records/7')

    expect(await screen.findByRole('img', { name: 'お気に入り未登録' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '感想' })).not.toBeInTheDocument()
  })

  it('左上の戻るは /records', async () => {
    fetchMock.mockResolvedValue(json(200, record))
    renderRoute('/records/7')

    expect(await screen.findByRole('link', { name: '戻る' })).toHaveAttribute('href', '/records')
  })

  it('他人の記録・存在しない記録（404）は「記録が見つかりません」', async () => {
    fetchMock.mockResolvedValue(json(404, { message: '記録が見つかりません' }))
    renderRoute('/records/999')

    expect(await screen.findByRole('heading', { name: '記録が見つかりません' })).toBeInTheDocument()
  })

  it('id が数字でなければ API を呼ばずに「記録が見つかりません」', async () => {
    renderRoute('/records/abc')

    expect(await screen.findByRole('heading', { name: '記録が見つかりません' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('それ以外のエラーはメッセージを表示する', async () => {
    fetchMock.mockResolvedValue(json(500, { message: 'サーバーでエラーが発生しました' }))
    renderRoute('/records/7')

    expect(await screen.findByRole('alert')).toHaveTextContent('記録を読み込めませんでした')
  })

  it('「編集する」で編集画面へ移動し、× で閲覧画面に戻る', async () => {
    // 閲覧に戻ると取り直すので、呼ばれるたびに新しい Response を返す
    fetchMock.mockImplementation(async () => json(200, record))
    const { router } = renderRoute('/records/7')

    await userEvent.click(await screen.findByRole('link', { name: '編集する' }))
    expect(router.state.location.pathname).toBe('/records/7/edit')
    expect(await screen.findByRole('heading', { name: 'サウナ記録を編集' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/records/7'))
    expect(await screen.findByRole('heading', { name: '森のサウナ湯屋' })).toBeInTheDocument()
  })

  it('「削除する」→ キャンセルなら削除しない', async () => {
    fetchMock.mockResolvedValue(json(200, record))
    const { router } = renderRoute('/records/7')

    await userEvent.click(await screen.findByRole('button', { name: '削除する' }))
    const dialog = screen.getByRole('alertdialog', { name: '本当に削除しますか？' })
    // 誤って Enter で確定しないよう、キャンセルにフォーカスしている
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    expect(router.state.location.pathname).toBe('/records/7')
  })

  it('「削除する」→ OK で DELETE して一覧へ移動する（履歴は置き換える）', async () => {
    fetchMock.mockImplementation(async (url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      if (url === '/api/sauna-records/7') return json(200, record)
      return json(200, { records: [], page: 1, size: 6, totalElements: 0, totalPages: 0 })
    })
    const { router } = renderRoute('/records/7')

    await userEvent.click(await screen.findByRole('button', { name: '削除する' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/records'))
    expect(await screen.findByText('まだ記録がありません')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/sauna-records/7', expect.objectContaining({ method: 'DELETE' }))
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('Esc でもダイアログを閉じる', async () => {
    fetchMock.mockResolvedValue(json(200, record))
    renderRoute('/records/7')

    await userEvent.click(await screen.findByRole('button', { name: '削除する' }))
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
