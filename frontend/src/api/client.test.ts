import { fetchAuthSession } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFetch } from './client'

vi.mock('aws-amplify/auth')

describe('apiFetch', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))
  })

  it('ログイン中はアクセストークンを Authorization: Bearer で付ける', async () => {
    vi.mocked(fetchAuthSession).mockResolvedValue({
      tokens: { accessToken: { toString: () => 'access-token', payload: {} } },
    })
    await apiFetch('/api/profile')

    const headers = fetchMock.mock.calls[0][1]?.headers as Headers
    expect(headers.get('Authorization')).toBe('Bearer access-token')
  })

  it('未ログインなら Authorization を付けない', async () => {
    vi.mocked(fetchAuthSession).mockResolvedValue({})
    await apiFetch('/api/profile')

    const headers = fetchMock.mock.calls[0][1]?.headers as Headers
    expect(headers.has('Authorization')).toBe(false)
  })
})
