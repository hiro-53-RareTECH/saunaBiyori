package com.saunabiyori.photo;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/photos")
public class PhotoController {

	private final PhotoService photoService;

	public PhotoController(PhotoService photoService) {
		this.photoService = photoService;
	}

	@PostMapping("/upload-url")
	@ResponseStatus(HttpStatus.CREATED)
	public UploadUrlResponse createUploadUrl(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody UploadUrlRequest request) {
		return photoService.createUploadUrl(jwt, request);
	}

	@PostMapping("/{id}/complete")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void complete(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
		photoService.complete(jwt, id);
	}
}
