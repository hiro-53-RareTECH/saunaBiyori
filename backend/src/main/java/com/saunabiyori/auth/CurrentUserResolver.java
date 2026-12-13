package com.saunabiyori.auth;

import com.saunabiyori.common.ForbiddenException;
import com.saunabiyori.common.UnauthorizedException;
import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * トークンの sub から users の行を特定する。URL やリクエストボディのユーザー ID は使わない。
 */
@Component
public class CurrentUserResolver {

	private final UserRepository userRepository;

	public CurrentUserResolver(UserRepository userRepository) {
		this.userRepository = userRepository;
	}

	/** プロフィールの作成前でも使える（GET・POST /api/profile 用）。 */
	public Optional<User> find(Jwt jwt) {
		return userRepository.findByCognitoSub(subOf(jwt));
	}

	/** /api/profile 以外の API 用。users に行がなければ 403（先に POST /api/profile が必要）。 */
	public User require(Jwt jwt) {
		return find(jwt).orElseThrow(() -> new ForbiddenException("プロフィールが作成されていません"));
	}

	public UUID subOf(Jwt jwt) {
		try {
			return UUID.fromString(jwt.getSubject());
		} catch (IllegalArgumentException | NullPointerException e) {
			throw new UnauthorizedException("トークンが正しくありません");
		}
	}
}
