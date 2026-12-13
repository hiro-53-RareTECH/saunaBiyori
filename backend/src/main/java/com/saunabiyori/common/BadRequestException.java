package com.saunabiyori.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** Bean Validation では確かめられない入力エラー（未来日など）。項目名とメッセージを errors で返す。 */
public class BadRequestException extends ApiException {

	public BadRequestException(String field, String message) {
		super(HttpStatus.BAD_REQUEST, "入力内容に誤りがあります", Map.of(field, message));
	}
}
