package com.saunabiyori.profile;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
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
	private final ProfileImageService profileImageService;

	public ProfileController(ProfileService profileService, ProfileImageService profileImageService) {
		this.profileService = profileService;
		this.profileImageService = profileImageService;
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

	@PostMapping("/image/upload-url")
	public ProfileImageUploadUrlResponse imageUploadUrl(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody ProfileImageUploadUrlRequest request) {
		return profileImageService.createUploadUrl(jwt, request);
	}

	@PutMapping("/image")
	public ProfileImageResponse setImage(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody SetProfileImageRequest request) {
		return profileImageService.setImage(jwt, request);
	}

	@DeleteMapping("/image")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteImage(@AuthenticationPrincipal Jwt jwt) {
		profileImageService.deleteImage(jwt);
	}
}
