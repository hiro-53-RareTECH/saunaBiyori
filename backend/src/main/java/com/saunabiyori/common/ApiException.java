package com.saunabiyori.common;

import org.springframework.http.HttpStatus;

/** HTTP のステータスとメッセージを持つ例外。GlobalExceptionHandler が {message} の形で返す。 */
public class ApiException extends RuntimeException {

	private final HttpStatus status;

	public ApiException(HttpStatus status, String message) {
		super(message);
		this.status = status;
	}

	public HttpStatus getStatus() {
		return status;
	}
}
