package com.saunabiyori.profile;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/profile")
public class ProfileController {

	private final ProfileService profileService;

	public ProfileController(ProfileService profileService) {
		this.profileService = profileService;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public ProfileResponse create(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody CreateProfileRequest request) {
		return profileService.create(jwt, request);
	}

	@GetMapping
	public ProfileResponse get(@AuthenticationPrincipal Jwt jwt) {
		return profileService.get(jwt);
	}

	@PutMapping
	public UpdateProfileResponse update(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody UpdateProfileRequest request) {
		return profileService.update(jwt, request);
	}
}
