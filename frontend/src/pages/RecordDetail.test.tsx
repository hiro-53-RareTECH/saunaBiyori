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
    expect(screen.getByRole('button', { name: 'お気に入り', pressed: true })).toBeInTheDocument()
  })

  it('お気に入りでなく感想がなければ、ハートは未登録・感想の欄は出さない', async () => {
    fetchMock.mockResolvedValue(json(200, { ...record, favorite: false, feedback: null }))
    renderRoute('/records/7')

    expect(await screen.findByRole('button', { name: 'お気に入り', pressed: false })).toBeInTheDocument()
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

  describe('右上のハート（お気に入り）', () => {
    /** GET は record を返し、お気に入りの API は favorite の結果を返す */
    function respond(favorite: (method: string) => Promise<Response>) {
      fetchMock.mockImplementation(async (url, init) => {
        if (url === '/api/sauna-records/7/favorite') return favorite(init!.method!)
        return json(200, record)
      })
    }

    it('応答を待たずに切り替わり、解除は DELETE・登録は PUT を呼ぶ', async () => {
      let release = () => {}
      respond(
        () =>
          new Promise((resolve) => {
            release = () => resolve(new Response(null, { status: 204 }))
          }),
      )
      renderRoute('/records/7')

      await userEvent.click(await screen.findByRole('button', { name: 'お気に入り', pressed: true }))
      // まだ応答していないが、表示は切り替わっている
      expect(screen.getByRole('button', { name: 'お気に入り', pressed: false })).toBeInTheDocument()
      release()

      await userEvent.click(screen.getByRole('button', { name: 'お気に入り', pressed: false }))
      expect(screen.getByRole('button', { name: 'お気に入り', pressed: true })).toBeInTheDocument()
      release()

      const calls = fetchMock.mock.calls.filter(([url]) => url === '/api/sauna-records/7/favorite')
      expect(calls.map(([, init]) => init?.method)).toEqual(['DELETE', 'PUT'])
      await waitFor(() => expect(screen.getByRole('button', { name: 'お気に入り', pressed: true })).toBeInTheDocument())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('失敗したら元に戻してエラーを表示し、次に成功したらエラーを消す', async () => {
      respond(async () => new Response('{}', { status: 500 }))
      renderRoute('/records/7')

      await userEvent.click(await screen.findByRole('button', { name: 'お気に入り', pressed: true }))

      expect(await screen.findByRole('alert')).toHaveTextContent('お気に入りを変更できませんでした')
      expect(screen.getByRole('button', { name: 'お気に入り', pressed: true })).toBeInTheDocument()

      respond(async () => new Response(null, { status: 204 }))
      await userEvent.click(screen.getByRole('button', { name: 'お気に入り', pressed: true }))
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
      expect(screen.getByRole('button', { name: 'お気に入り', pressed: false })).toBeInTheDocument()
    })

    it('記録が削除済み（404）なら「記録が見つかりません」', async () => {
      fetchMock.mockResolvedValueOnce(json(200, record))
      renderRoute('/records/7')
      const heart = await screen.findByRole('button', { name: 'お気に入り' })
      // 別のタブで削除された。以降はお気に入りも閲覧も 404
      fetchMock.mockImplementation(async () => json(404, { message: '記録が見つかりません' }))

      await userEvent.click(heart)

      expect(await screen.findByText('記録が見つかりません')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
