package com.saunabiyori.profile;

/** uploadUrl へブラウザから直接 PUT し、key を PUT /api/profile/image に渡す。 */
public record ProfileImageUploadUrlResponse(String key, String uploadUrl) {
}
