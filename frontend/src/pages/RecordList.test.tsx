import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fetchAuthSession, getCurrentUser } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecordListItem, RecordPage } from '../api/records'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

const fetchMock = vi.fn<typeof fetch>()

function item(id: number, overrides: Partial<RecordListItem> = {}): RecordListItem {
  return {
    id,
    saunaName: `サウナ${id}`,
    visitDay: '2026-09-20',
    thumbnailUrl: null,
    saunaRoom: 4.5,
    coldBath: 4.8,
    relaxationArea: 4.3,
    overallScore: 4.6,
    favorite: false,
    feedback: null,
    ...overrides,
  }
}

function pageOf(records: RecordListItem[], page = 1, totalPages = 1): RecordPage {
  return { records, page, size: 6, totalElements: records.length, totalPages }
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

/** API を呼んだ URL（/api/sauna-records?sort=...&page=...）の一覧 */
function requestedUrls() {
  return fetchMock.mock.calls.map(([url]) => url as string)
}

/** 一覧はリクエストの sort・page に応じて返すページを決める。閲覧（/api/sauna-records/{id}）は記録を返す */
function respondWith(handler: (sort: string, page: number) => RecordPage) {
  fetchMock.mockImplementation(async (url) => {
    const { pathname, searchParams } = new URL(url as string, 'http://localhost')
    if (pathname === '/api/profile') return json({ id: 1, username: 'サウナ太郎', profileImageUrl: null, totalCount: 1 })
    const detail = /^\/api\/sauna-records\/(\d+)$/.exec(pathname)
    if (detail) {
      const record = { ...item(Number(detail[1])), photos: [] }
      return json(record)
    }
    return json(handler(searchParams.get('sort')!, Number(searchParams.get('page'))))
  })
}

/**
 * 削除のテスト用に、記録を持つ API の代わり。一覧は new の順（id の大きい順）に6件ずつ返し、
 * 範囲外のページは最後のページを返す（docs/api.md）。DELETE で記録を消して 204 を返す。
 */
function fakeServer(ids: number[]) {
  const records = ids.map((id) => item(id))
  fetchMock.mockImplementation(async (url, init) => {
    const { pathname, searchParams } = new URL(url as string, 'http://localhost')
    const detail = /^\/api\/sauna-records\/(\d+)$/.exec(pathname)
    if (detail && init?.method === 'DELETE') {
      const index = records.findIndex((r) => r.id === Number(detail[1]))
      if (index === -1) return new Response(JSON.stringify({ message: '記録が見つかりません' }), { status: 404 })
      records.splice(index, 1)
      return new Response(null, { status: 204 })
    }
    const sorted = [...records].sort((a, b) => b.id - a.id)
    const totalPages = Math.ceil(sorted.length / 6)
    const page = Math.min(Number(searchParams.get('page')), Math.max(totalPages, 1))
    return json({ ...pageOf(sorted.slice((page - 1) * 6, page * 6), page, totalPages), totalElements: sorted.length })
  })
}

function deleteCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE').map(([url]) => url as string)
}

/**
 * お気に入りのテスト用に、記録を持つ API の代わり。一覧は sort=favorite ならお気に入りが先、どの並びも次は id の大きい順。
 * PUT / DELETE .../favorite は server.respond の結果を返す（既定は記録を書き換えて 204、なければ 404）。
 */
function favoriteServer(records: RecordListItem[]) {
  const server = {
    respond: async (id: number, favorite: boolean): Promise<Response> => {
      const record = records.find((r) => r.id === id)
      if (!record) return new Response(JSON.stringify({ message: '記録が見つかりません' }), { status: 404 })
      record.favorite = favorite
      return new Response(null, { status: 204 })
    },
  }
  fetchMock.mockImplementation(async (url, init) => {
    const { pathname, searchParams } = new URL(url as string, 'http://localhost')
    const favorite = /^\/api\/sauna-records\/(\d+)\/favorite$/.exec(pathname)
    if (favorite) return server.respond(Number(favorite[1]), init?.method === 'PUT')
    const byFavorite = searchParams.get('sort') === 'favorite'
    const sorted = [...records].sort(
      (a, b) => (byFavorite ? Number(b.favorite) - Number(a.favorite) : 0) || b.id - a.id,
    )
    return json(pageOf(sorted.map((r) => ({ ...r }))))
  })
  return server
}

/** お気に入りの API を呼んだ順（"PUT /api/sauna-records/1/favorite" の形） */
function favoriteCalls() {
  return fetchMock.mock.calls
    .filter(([url]) => (url as string).endsWith('/favorite'))
    .map(([url, init]) => `${init?.method} ${url as string}`)
}

function listCallCount() {
  return requestedUrls().filter((url) => url.startsWith('/api/sauna-records?')).length
}

/** 表示しているカードのサウナ名（上から順） */
function cardNames() {
  return screen.getAllByRole('link', { name: /^サウナ\d+$/ }).map((link) => link.textContent)
}

describe('RecordList', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(fetchAuthSession).mockResolvedValue({})
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('scrollTo', vi.fn())
    fetchMock.mockReset()
  })

  it('記録のカードを表示する（評価・感想・写真のプレースホルダー）', async () => {
    respondWith(() =>
      pageOf([item(1, { saunaName: '森のサウナ湯屋', favorite: true, feedback: '薪ストーブの香りが最高' }), item(2)]),
    )
    renderRoute('/records')

    const card = (await screen.findByRole('link', { name: '森のサウナ湯屋' })).closest('article')!
    const c = within(card)
    expect(c.getByText('2026.09.20')).toBeInTheDocument()
    expect(c.getByLabelText('総合評価 4.6')).toBeInTheDocument()
    expect(c.getByText('サウナ室 4.5')).toBeInTheDocument()
    expect(c.getByText('水風呂 4.8')).toBeInTheDocument()
    expect(c.getByText('休憩 4.3')).toBeInTheDocument()
    expect(c.getByText('薪ストーブの香りが最高')).toHaveClass('line-clamp-2')
    expect(c.getByRole('img', { name: '写真はありません' })).toBeInTheDocument()
    expect(c.getByRole('button', { name: '森のサウナ湯屋をお気に入り', pressed: true })).toBeInTheDocument()
    expect(c.getByRole('link', { name: '森のサウナ湯屋を編集' })).toBeInTheDocument()
    expect(c.getByRole('button', { name: '森のサウナ湯屋を削除' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'サウナ2をお気に入り', pressed: false })).toBeInTheDocument()
    expect(requestedUrls()[0]).toBe('/api/sauna-records?sort=new&page=1')
    // 1ページだけならページ番号は出さない
    expect(screen.queryByRole('navigation', { name: 'ページ' })).not.toBeInTheDocument()
  })

  it('サムネイルがあれば署名付きURLの画像を出し、なければプレースホルダー', async () => {
    const url = 'http://localhost:9000/sauna-photos/users/1/photos/a.jpg?X-Amz-Signature=a'
    respondWith(() => pageOf([item(1, { thumbnailUrl: url }), item(2)]))
    renderRoute('/records')

    const withPhoto = (await screen.findByRole('link', { name: 'サウナ1' })).closest('article')!
    expect(within(withPhoto).getByRole('img', { name: 'サウナ1の写真' })).toHaveAttribute('src', url)
    const withoutPhoto = screen.getByRole('link', { name: 'サウナ2' }).closest('article')!
    expect(within(withoutPhoto).getByRole('img', { name: '写真はありません' })).toBeInTheDocument()
  })

  it('サムネイルが読めず、取得から時間がたっていれば（署名付きURLの期限切れ）一覧を取り直す', async () => {
    let n = 0
    respondWith(() => pageOf([item(1, { thumbnailUrl: `http://localhost:9000/a.jpg?v=${++n}` })]))
    renderRoute('/records')
    const image = await screen.findByRole('img', { name: 'サウナ1の写真' })

    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60 * 1000)
    try {
      fireEvent.error(image)
      expect(await screen.findByRole('img', { name: 'サウナ1の写真' })).toHaveAttribute(
        'src',
        'http://localhost:9000/a.jpg?v=2',
      )
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      now.mockRestore()
    }
  })

  it('取得したばかりのサムネイルが読めなければ、取り直さずにプレースホルダーを出す', async () => {
    respondWith(() => pageOf([item(1, { thumbnailUrl: 'http://localhost:9000/missing.jpg' })]))
    renderRoute('/records')

    fireEvent.error(await screen.findByRole('img', { name: 'サウナ1の写真' }))

    expect(await screen.findByRole('img', { name: '写真を表示できません' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('URL の sort・page で API を呼ぶ（リロードしても状態が保たれる）', async () => {
    respondWith((_, page) => pageOf([item(7)], page, 2))
    renderRoute('/records?sort=rating&page=2')

    await screen.findByRole('link', { name: 'サウナ7' })
    expect(requestedUrls()[0]).toBe('/api/sauna-records?sort=rating&page=2')
    expect(screen.getByRole('button', { name: '評価が高い順' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '2ページ目' })).toHaveAttribute('aria-current', 'page')
  })

  it('ページ番号を押すとそのページを表示する', async () => {
    respondWith((_, page) => pageOf(page === 1 ? [1, 2, 3, 4, 5, 6].map((id) => item(id)) : [item(7)], page, 2))
    const { router } = renderRoute('/records')
    await screen.findByRole('link', { name: 'サウナ1' })

    await userEvent.click(screen.getByRole('button', { name: '2ページ目' }))

    expect(await screen.findByRole('link', { name: 'サウナ7' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sort=new&page=2')
    expect(requestedUrls()).toContain('/api/sauna-records?sort=new&page=2')
  })

  it('並び替えると1ページ目に戻る', async () => {
    respondWith((sort, page) => pageOf([item(sort === 'favorite' ? 10 : page)], page, 2))
    const { router } = renderRoute('/records?sort=new&page=2')
    await screen.findByRole('link', { name: 'サウナ2' })

    await userEvent.click(screen.getByRole('button', { name: 'お気に入り優先' }))

    expect(await screen.findByRole('link', { name: 'サウナ10' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sort=favorite&page=1')
    expect(requestedUrls()).toContain('/api/sauna-records?sort=favorite&page=1')
    expect(screen.getByRole('button', { name: 'お気に入り優先' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '新しい順' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('範囲外のページは、返ってきた最後のページに URL を直す', async () => {
    respondWith(() => pageOf([item(7)], 2, 2))
    const { router } = renderRoute('/records?sort=old&page=99')

    await screen.findByRole('link', { name: 'サウナ7' })
    await waitFor(() => expect(router.state.location.search).toBe('?sort=old&page=2'))
    expect(screen.getByRole('button', { name: '2ページ目' })).toHaveAttribute('aria-current', 'page')
  })

  it('決めていない sort・page は 新しい順・1ページ目 として扱う', async () => {
    respondWith((_, page) => pageOf([item(1)], page, 1))
    const { router } = renderRoute('/records?sort=popular&page=abc')

    await screen.findByRole('link', { name: 'サウナ1' })
    expect(requestedUrls()[0]).toBe('/api/sauna-records?sort=new&page=1')
    await waitFor(() => expect(router.state.location.search).toBe('?sort=new&page=1'))
  })

  it('0件なら「まだ記録がありません」と作成ボタンを表示する', async () => {
    respondWith(() => pageOf([], 1, 0))
    const { router } = renderRoute('/records')

    expect(await screen.findByText('まだ記録がありません')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '記録を作成する' }))
    expect(router.state.location.pathname).toBe('/records/new')
  })

  it('カードを押すと閲覧画面へ移動する', async () => {
    respondWith(() => pageOf([item(5)]))
    const { router } = renderRoute('/records')

    await userEvent.click(await screen.findByRole('link', { name: 'サウナ5' }))
    expect(router.state.location.pathname).toBe('/records/5')
    expect(await screen.findByRole('heading', { level: 1, name: 'サウナ5' })).toBeInTheDocument()
  })

  it('右上の人のアイコンでマイページ、＋で作成画面へ移動する', async () => {
    respondWith(() => pageOf([item(1)]))
    const { router } = renderRoute('/records')
    await screen.findByRole('link', { name: 'サウナ1' })

    await userEvent.click(screen.getByRole('link', { name: 'マイページ' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'マイページ' })).toBeInTheDocument()

    await router.navigate('/records')
    await userEvent.click(await screen.findByRole('link', { name: '記録を作成' }))
    expect(router.state.location.pathname).toBe('/records/new')
  })

  it('読み込めなければエラーを表示する', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }))
    renderRoute('/records')
    expect(await screen.findByText(/記録を読み込めませんでした/)).toBeInTheDocument()
  })

  it('鉛筆を押すと編集画面へ移動する', async () => {
    respondWith(() => pageOf([item(5)]))
    const { router } = renderRoute('/records')

    await userEvent.click(await screen.findByRole('link', { name: 'サウナ5を編集' }))
    expect(router.state.location.pathname).toBe('/records/5/edit')
    expect(await screen.findByRole('heading', { name: 'サウナ記録を編集' })).toBeInTheDocument()
  })

  it('ゴミ箱 → キャンセルなら削除しない', async () => {
    fakeServer([1, 2])
    renderRoute('/records')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ2を削除' }))
    const dialog = screen.getByRole('alertdialog', { name: '本当に削除しますか？' })
    expect(within(dialog).getByText('この操作は取り消せません。サウナ記録が完全に削除されます。')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteCalls()).toEqual([])
    expect(screen.getByRole('link', { name: 'サウナ2' })).toBeInTheDocument()
  })

  it('ゴミ箱 → OK で削除して一覧を取り直す', async () => {
    fakeServer([1, 2])
    renderRoute('/records')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ2を削除' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(screen.queryByRole('link', { name: 'サウナ2' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'サウナ1' })).toBeInTheDocument()
    expect(deleteCalls()).toEqual(['/api/sauna-records/2'])
  })

  it('削除でページが空になったら1つ前のページを表示する', async () => {
    // 7件。2ページ目は id=1 の1件だけ
    fakeServer([1, 2, 3, 4, 5, 6, 7])
    const { router } = renderRoute('/records?sort=new&page=2')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ1を削除' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'OK' }))

    expect(await screen.findByRole('link', { name: 'サウナ7' })).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?sort=new&page=1'))
    // 1ページだけになったのでページ番号は出ない
    expect(screen.queryByRole('navigation', { name: 'ページ' })).not.toBeInTheDocument()
  })

  it('削除に失敗したらダイアログにエラーを表示する', async () => {
    fakeServer([1])
    renderRoute('/records')
    await userEvent.click(await screen.findByRole('button', { name: 'サウナ1を削除' }))
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }))

    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'OK' }))

    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('削除できませんでした')
    expect(screen.getByRole('link', { name: 'サウナ1' })).toBeInTheDocument()
  })

  it('ハートを押すと応答を待たずに切り替わり、登録は PUT・解除は DELETE を呼ぶ（新しい順なら一覧は取り直さない）', async () => {
    const server = favoriteServer([item(1), item(2, { favorite: true })])
    const respond = server.respond
    let release = () => {}
    server.respond = (id, favorite) =>
      new Promise((resolve) => {
        release = () => resolve(respond(id, favorite))
      })
    renderRoute('/records')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ1をお気に入り', pressed: false }))
    // まだ応答していないが、表示は切り替わっている
    expect(screen.getByRole('button', { name: 'サウナ1をお気に入り', pressed: true })).toBeInTheDocument()
    release()

    await userEvent.click(screen.getByRole('button', { name: 'サウナ2をお気に入り', pressed: true }))
    expect(screen.getByRole('button', { name: 'サウナ2をお気に入り', pressed: false })).toBeInTheDocument()
    release()

    await waitFor(() =>
      expect(favoriteCalls()).toEqual(['PUT /api/sauna-records/1/favorite', 'DELETE /api/sauna-records/2/favorite']),
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(listCallCount()).toBe(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('失敗したら元に戻してエラーを表示し、次に成功したらエラーを消す', async () => {
    const server = favoriteServer([item(1)])
    const respond = server.respond
    server.respond = async () => new Response('{}', { status: 500 })
    renderRoute('/records')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ1をお気に入り', pressed: false }))

    expect(await screen.findByRole('alert')).toHaveTextContent('お気に入りを変更できませんでした')
    expect(screen.getByRole('button', { name: 'サウナ1をお気に入り', pressed: false })).toBeInTheDocument()

    server.respond = respond
    await userEvent.click(screen.getByRole('button', { name: 'サウナ1をお気に入り', pressed: false }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'サウナ1をお気に入り', pressed: true })).toBeInTheDocument()
  })

  it('「お気に入り優先」なら、切り替えたあとに一覧を取り直す', async () => {
    favoriteServer([item(1), item(2)])
    renderRoute('/records?sort=favorite&page=1')
    await screen.findByRole('link', { name: 'サウナ1' })
    expect(cardNames()).toEqual(['サウナ2', 'サウナ1'])

    await userEvent.click(screen.getByRole('button', { name: 'サウナ1をお気に入り' }))

    await waitFor(() => expect(cardNames()).toEqual(['サウナ1', 'サウナ2']))
    expect(listCallCount()).toBe(2)
  })

  it('記録が削除済み（404）なら、エラーは出さずに一覧を取り直す', async () => {
    const records = [item(1), item(2)]
    const server = favoriteServer(records)
    const respond = server.respond
    server.respond = (id, favorite) => {
      // 別のタブで削除された
      records.splice(
        records.findIndex((r) => r.id === id),
        1,
      )
      return respond(id, favorite)
    }
    renderRoute('/records')

    await userEvent.click(await screen.findByRole('button', { name: 'サウナ1をお気に入り' }))

    await waitFor(() => expect(screen.queryByRole('link', { name: 'サウナ1' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'サウナ2' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
