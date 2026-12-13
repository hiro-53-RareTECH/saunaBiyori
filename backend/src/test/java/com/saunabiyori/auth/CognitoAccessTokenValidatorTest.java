package com.saunabiyori.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

/** jwt()（spring-security-test）は JwtDecoder を通らないので、token_use・client_id の確認はここで行う。 */
class CognitoAccessTokenValidatorTest {

	private final CognitoAccessTokenValidator validator = new CognitoAccessTokenValidator("my-client");

	@Test
	void accessTokenForThisClientIsValid() {
		assertThat(validator.validate(token(Map.of("token_use", "access", "client_id", "my-client"))).hasErrors())
				.isFalse();
	}

	@Test
	void idTokenIsRejected() {
		assertThat(validator.validate(token(Map.of("token_use", "id", "client_id", "my-client"))).hasErrors())
				.isTrue();
	}

	@Test
	void missingTokenUseIsRejected() {
		assertThat(validator.validate(token(Map.of("client_id", "my-client"))).hasErrors()).isTrue();
	}

	@Test
	void otherClientIsRejected() {
		assertThat(validator.validate(token(Map.of("token_use", "access", "client_id", "other-client"))).hasErrors())
				.isTrue();
	}

	@Test
	void missingClientIdIsRejected() {
		assertThat(validator.validate(token(Map.of("token_use", "access"))).hasErrors()).isTrue();
	}

	@Test
	void everythingIsRejectedWhenClientIdIsNotConfigured() {
		CognitoAccessTokenValidator notConfigured = new CognitoAccessTokenValidator("");
		assertThat(notConfigured.validate(token(Map.of("token_use", "access", "client_id", ""))).hasErrors())
				.isTrue();
	}

	private static Jwt token(Map<String, Object> claims) {
		Jwt.Builder builder = Jwt.withTokenValue("token")
				.header("alg", "RS256")
				.subject("11111111-1111-1111-1111-111111111111")
				.issuedAt(Instant.now())
				.expiresAt(Instant.now().plusSeconds(60));
		claims.forEach(builder::claim);
		return builder.build();
	}
}
