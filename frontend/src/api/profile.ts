import { apiFetch } from './client'

export type Profile = {
  id: number
  username: string
  profileImageUrl: string | null
  totalCount: number
}

export function getProfile(): Promise<Profile> {
  return apiFetch<Profile>('/api/profile')
}

export function createProfile(username: string): Promise<Profile> {
  return apiFetch<Profile>('/api/profile', {
    method: 'POST',
    body: JSON.stringify({ username }),
  })
}
