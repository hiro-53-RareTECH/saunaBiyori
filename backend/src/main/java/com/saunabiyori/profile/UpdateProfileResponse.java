package com.saunabiyori.profile;

/** PUT /api/profile のレスポンス。totalCount は含めない（docs/api.md）。 */
public record UpdateProfileResponse(Long id, String username, String profileImageUrl) {
}
