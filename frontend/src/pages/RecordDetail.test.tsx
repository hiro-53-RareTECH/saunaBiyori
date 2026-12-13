import { screen } from '@testing-library/react'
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

  it('編集・削除はまだ押せない', async () => {
    fetchMock.mockResolvedValue(json(200, { ...record, favorite: false, feedback: null }))
    renderRoute('/records/7')

    expect(await screen.findByRole('button', { name: '編集する' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '削除する' })).toBeDisabled()
    expect(screen.getByRole('img', { name: 'お気に入り未登録' })).toBeInTheDocument()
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
})
