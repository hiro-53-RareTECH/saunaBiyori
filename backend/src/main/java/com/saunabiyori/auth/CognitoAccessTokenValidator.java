package com.saunabiyori.auth;

import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Cognito のアクセストークンであることを確かめる（署名・期限・発行者は標準の検証で確認する）。
 * - token_use が "access"（ID トークンは受け付けない）
 * - client_id がこのアプリのクライアント ID（アクセストークンには aud がないため）
 */
public class CognitoAccessTokenValidator implements OAuth2TokenValidator<Jwt> {

	private final String clientId;

	public CognitoAccessTokenValidator(String clientId) {
		this.clientId = clientId;
	}

	@Override
	public OAuth2TokenValidatorResult validate(Jwt jwt) {
		if (!"access".equals(jwt.getClaimAsString("token_use"))) {
			return failure("token_use が access ではありません");
		}
		// クライアント ID が未設定なら、どのトークンも受け付けない
		if (clientId == null || clientId.isBlank() || !clientId.equals(jwt.getClaimAsString("client_id"))) {
			return failure("client_id が一致しません");
		}
		return OAuth2TokenValidatorResult.success();
	}

	private static OAuth2TokenValidatorResult failure(String description) {
		return OAuth2TokenValidatorResult.failure(
				new OAuth2Error(OAuth2ErrorCodes.INVALID_TOKEN, description, null));
	}
}
