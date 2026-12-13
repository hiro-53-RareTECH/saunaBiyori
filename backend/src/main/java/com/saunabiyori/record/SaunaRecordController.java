package com.saunabiyori.record;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/sauna-records")
public class SaunaRecordController {

	private final SaunaRecordService recordService;

	public SaunaRecordController(SaunaRecordService recordService) {
		this.recordService = recordService;
	}

	@GetMapping
	public SaunaRecordListResponse list(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(defaultValue = "new") String sort, @RequestParam(defaultValue = "1") int page) {
		return recordService.list(jwt, sort, page);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public SaunaRecordResponse create(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody SaunaRecordRequest request) {
		return recordService.create(jwt, request);
	}

	@GetMapping("/{id}")
	public SaunaRecordResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
		return recordService.get(jwt, id);
	}

	@PutMapping("/{id}")
	public SaunaRecordResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
			@Valid @RequestBody SaunaRecordRequest request) {
		return recordService.update(jwt, id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
		recordService.delete(jwt, id);
	}

	@PutMapping("/{id}/favorite")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void addFavorite(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
		recordService.setFavorite(jwt, id, true);
	}

	@DeleteMapping("/{id}/favorite")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void removeFavorite(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
		recordService.setFavorite(jwt, id, false);
	}
}
