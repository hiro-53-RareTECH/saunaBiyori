package com.saunabiyori.profile;

/** profileImageUrl は表示用の署名付きURL（1時間）。画像がなければ null。 */
public record ProfileResponse(Long id, String username, String profileImageUrl, long totalCount) {
}
