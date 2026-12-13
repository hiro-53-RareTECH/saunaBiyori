package com.saunabiyori.profile;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.ConflictException;
import com.saunabiyori.common.NotFoundException;
import com.saunabiyori.record.SaunaRecordRepository;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfileService {

	private final UserRepository userRepository;
	private final SaunaRecordRepository recordRepository;
	private final CurrentUserResolver currentUserResolver;
	private final ProfileImageService profileImageService;

	public ProfileService(UserRepository userRepository, SaunaRecordRepository recordRepository,
			CurrentUserResolver currentUserResolver, ProfileImageService profileImageService) {
		this.userRepository = userRepository;
		this.recordRepository = recordRepository;
		this.currentUserResolver = currentUserResolver;
		this.profileImageService = profileImageService;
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
		return toResponse(user, recordRepository.countByUserId(user.getId()));
	}

	@Transactional
	public UpdateProfileResponse update(Jwt jwt, UpdateProfileRequest request) {
		User user = currentUserResolver.require(jwt);
		user.changeUsername(request.username());
		return new UpdateProfileResponse(user.getId(), user.getUsername(), profileImageService.imageUrlOf(user));
	}

	private ProfileResponse toResponse(User user, long totalCount) {
		return new ProfileResponse(user.getId(), user.getUsername(), profileImageService.imageUrlOf(user), totalCount);
	}

	private static ConflictException alreadyExists() {
		return new ConflictException("プロフィールは作成済みです");
	}
}
