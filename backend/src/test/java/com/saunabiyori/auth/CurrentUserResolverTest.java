package com.saunabiyori.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saunabiyori.common.ForbiddenException;
import com.saunabiyori.common.UnauthorizedException;
import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class CurrentUserResolverTest {

	@Autowired
	CurrentUserResolver resolver;

	@Autowired
	UserRepository userRepository;

	@Test
	void requireReturnsTheUserForTheSub() {
		UUID sub = UUID.randomUUID();
		User saved = userRepository.save(new User(sub, "さうな太郎"));
		assertThat(resolver.require(token(sub.toString())).getId()).isEqualTo(saved.getId());
	}

	@Test
	void requireIsForbiddenWhenProfileIsNotCreated() {
		assertThatThrownBy(() -> resolver.require(token(UUID.randomUUID().toString())))
				.isInstanceOf(ForbiddenException.class);
	}

	@Test
	void subThatIsNotUuidIsUnauthorized() {
		assertThatThrownBy(() -> resolver.find(token("not-a-uuid")))
				.isInstanceOf(UnauthorizedException.class);
	}

	private static Jwt token(String sub) {
		return Jwt.withTokenValue("token").header("alg", "RS256").subject(sub).build();
	}
}
