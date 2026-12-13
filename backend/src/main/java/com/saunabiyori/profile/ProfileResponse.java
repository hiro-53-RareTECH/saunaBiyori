package com.saunabiyori.profile;

/** profileImageUrl は署名付きURL。画像機能（4章）までは常に null。 */
public record ProfileResponse(Long id, String username, String profileImageUrl, long totalCount) {
}
