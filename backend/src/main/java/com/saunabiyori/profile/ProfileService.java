package com.saunabiyori.profile;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.ConflictException;
import com.saunabiyori.common.NotFoundException;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfileService {

	private final UserRepository userRepository;
	private final CurrentUserResolver currentUserResolver;

	public ProfileService(UserRepository userRepository, CurrentUserResolver currentUserResolver) {
		this.userRepository = userRepository;
		this.currentUserResolver = currentUserResolver;
	}

	@Transactional
	public ProfileResponse create(Jwt jwt, CreateProfileRequest request) {
		UUID sub = currentUserResolver.subOf(jwt);
		if (userRepository.existsByCognitoSub(sub)) {
			throw alreadyExists();
		}
		try {
			// 同時に2回呼ばれたときは cognito_sub の UNIQUE 制約で止まる
			User user = userRepository.saveAndFlush(new User(sub, request.username()));
			return toResponse(user, 0);
		} catch (DataIntegrityViolationException e) {
			throw alreadyExists();
		}
	}

	@Transactional(readOnly = true)
	public ProfileResponse get(Jwt jwt) {
		User user = currentUserResolver.find(jwt)
				.orElseThrow(() -> new NotFoundException("プロフィールが作成されていません"));
		return toResponse(user, userRepository.countSaunaRecords(user.getId()));
	}

	private static ProfileResponse toResponse(User user, long totalCount) {
		return new ProfileResponse(user.getId(), user.getUsername(), null, totalCount);
	}

	private static ConflictException alreadyExists() {
		return new ConflictException("プロフィールは作成済みです");
	}
}
