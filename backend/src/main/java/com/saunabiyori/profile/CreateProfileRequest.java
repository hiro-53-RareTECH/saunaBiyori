package com.saunabiyori.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProfileRequest(
		@NotBlank(message = "ユーザー名を入力してください")
		@Size(max = 50, message = "ユーザー名は50文字以内で入力してください")
		String username) {
}
