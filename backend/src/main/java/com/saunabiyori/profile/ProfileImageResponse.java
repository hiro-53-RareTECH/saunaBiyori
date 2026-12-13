package com.saunabiyori.profile;

/** PUT /api/profile/image のレスポンス。profileImageUrl は表示用の署名付きURL。 */
public record ProfileImageResponse(String profileImageUrl) {
}
