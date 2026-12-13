package com.saunabiyori.profile;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** POST /api/profile/image/upload-url。contentType が image/jpeg・image/png かは ProfileImageService で確認する。 */
public record ProfileImageUploadUrlRequest(
		@NotBlank(message = "ファイルの形式を指定してください")
		String contentType,

		@NotNull(message = "ファイルのサイズを指定してください")
		@Min(value = 1, message = "空のファイルはアップロードできません")
		@Max(value = ProfileImageService.MAX_FILE_SIZE, message = "5MB以下のファイルを選んでください")
		Long size) {
}
