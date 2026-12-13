package com.saunabiyori.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * HTTP のステータスとメッセージを持つ例外。GlobalExceptionHandler が {message, errors} の形で返す。
 * errors は入力エラー（項目ごとのメッセージ）のときだけ持つ。
 */
public class ApiException extends RuntimeException {

	private final HttpStatus status;
	private final Map<String, String> errors;

	public ApiException(HttpStatus status, String message) {
		this(status, message, null);
	}

	public ApiException(HttpStatus status, String message, Map<String, String> errors) {
		super(message);
		this.status = status;
		this.errors = errors;
	}

	public HttpStatus getStatus() {
		return status;
	}

	/** 項目ごとのエラー。なければ null。 */
	public Map<String, String> getErrors() {
		return errors;
	}
}
