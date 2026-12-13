package com.saunabiyori.profile;

import jakarta.validation.constraints.NotBlank;

/** PUT /api/profile/image。key は upload-url で受け取ったもの。 */
public record SetProfileImageRequest(@NotBlank(message = "画像を指定してください") String key) {
}
