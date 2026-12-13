package com.saunabiyori.photo;

/** uploadUrl へブラウザから直接 PUT する（Content-Type を付ける。Authorization は付けない）。 */
public record UploadUrlResponse(Long photoId, String uploadUrl) {
}
