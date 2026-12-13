package com.saunabiyori.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Map;

/**
 * エラーレスポンスの形（docs/api.md）: { "message": "...", "errors": { "項目名": "メッセージ" } }。
 * errors は入力エラーのときだけ返す。
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ErrorResponse(String message, Map<String, String> errors) {

	public static ErrorResponse of(String message) {
		return new ErrorResponse(message, null);
	}
}
