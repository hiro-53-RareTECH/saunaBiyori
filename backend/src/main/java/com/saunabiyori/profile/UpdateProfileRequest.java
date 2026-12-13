package com.saunabiyori.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** username は前後の空白（全角を含む）を取り除いてから 1〜50文字かを確かめる。 */
public record UpdateProfileRequest(
		@NotBlank(message = "ユーザー名を入力してください")
		@Size(max = 50, message = "ユーザー名は50文字以内で入力してください")
		String username) {

	public UpdateProfileRequest {
		username = username == null ? null : username.strip();
	}
}
