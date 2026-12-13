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

export type UpdatedProfile = Omit<Profile, 'totalCount'>

/** ユーザー名の変更。レスポンスに totalCount は含まれない（docs/api.md） */
export function updateProfile(username: string): Promise<UpdatedProfile> {
  return apiFetch<UpdatedProfile>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify({ username }),
  })
}
