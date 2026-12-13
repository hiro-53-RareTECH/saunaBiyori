package com.saunabiyori.photo;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** POST /api/photos/upload-url。contentType が image/jpeg・image/png かは PhotoService で確認する。 */
public record UploadUrlRequest(
		@NotBlank(message = "ファイルの形式を指定してください")
		String contentType,

		@NotNull(message = "ファイルのサイズを指定してください")
		@Min(value = 1, message = "空のファイルはアップロードできません")
		@Max(value = PhotoService.MAX_FILE_SIZE, message = "10MB以下のファイルを選んでください")
		Long size) {
}
