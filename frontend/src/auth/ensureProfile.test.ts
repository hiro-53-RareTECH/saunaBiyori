import { fetchAuthSession, fetchUserAttributes } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureProfile } from './ensureProfile'

vi.mock('aws-amplify/auth')

const profile = { id: 1, username: 'サウナ太郎', profileImageUrl: null, totalCount: 0 }

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('ensureProfile', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    vi.mocked(fetchAuthSession).mockResolvedValue({})
  })

  it('GET /api/profile が 200 なら POST しない', async () => {
    fetchMock.mockResolvedValueOnce(json(200, profile))

    await expect(ensureProfile()).resolves.toEqual(profile)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/profile')
  })

  it('GET /api/profile が 404 なら preferred_username で POST /api/profile を呼ぶ', async () => {
    vi.mocked(fetchUserAttributes).mockResolvedValue({ preferred_username: 'サウナ太郎', email: 'taro@example.com' })
    fetchMock.mockResolvedValueOnce(json(404, { message: 'プロフィールが未作成です' }))
    fetchMock.mockResolvedValueOnce(json(201, profile))

    await expect(ensureProfile()).resolves.toEqual(profile)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/profile')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({ username: 'サウナ太郎' })
  })

  it('404 以外のエラーはそのまま投げ、POST しない', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { message: 'error' }))

    await expect(ensureProfile()).rejects.toMatchObject({ status: 500 })
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
