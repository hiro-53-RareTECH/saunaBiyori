package com.saunabiyori.photo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import com.saunabiyori.storage.S3Properties;
import com.saunabiyori.storage.StorageService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 写真のアップロード。S3 はモックにせず compose の s3 サービスのテスト用バケットを使う（docs/decisions.md #57）。
 * 署名付きURLへ実際に PUT してから complete を呼ぶ。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PhotoControllerTest {

	static final int MAX_SIZE = 10_485_760;

	@Autowired
	MockMvc mockMvc;

	@Autowired
	UserRepository userRepository;

	@Autowired
	SaunaPhotoRepository photoRepository;

	@Autowired
	S3Client s3Client;

	@Autowired
	StorageService storageService;

	@Autowired
	S3Properties s3Properties;

	private final JsonMapper json = JsonMapper.builder().build();
	private final HttpClient http = HttpClient.newHttpClient();

	private final UUID sub = UUID.randomUUID();
	private User me;
	/** テストで S3 に置いた（かもしれない）キー。@AfterEach で消す */
	private final List<String> createdKeys = new ArrayList<>();

	@BeforeEach
	void setUp() {
		ensureBucket();
		me = userRepository.save(new User(sub, "さうな太郎"));
	}

	@AfterEach
	void cleanUpObjects() {
		createdKeys.forEach(storageService::delete);
	}

	// ---- アップロードURL発行 ----

	@Test
	void uploadUrlReturns201AndRegistersPending() throws Exception {
		JsonNode res = uploadUrl("image/jpeg", 1234, sub);

		SaunaPhoto saved = photoRepository.findById(res.get("photoId").asLong()).orElseThrow();
		assertThat(saved.getUserId()).isEqualTo(me.getId());
		assertThat(saved.getStatus()).isEqualTo(PhotoStatus.PENDING);
		assertThat(saved.getS3Key()).startsWith("users/" + me.getId() + "/photos/").endsWith(".jpg");
		assertThat(saved.getContentType()).isEqualTo("image/jpeg");
		assertThat(saved.getFileSize()).isEqualTo(1234);
		assertThat(saved.getSaunaRecordId()).isNull();
		assertThat(res.get("uploadUrl").asString()).contains(saved.getS3Key()).contains("X-Amz-Signature=");
	}

	@Test
	void uploadUrlForPngUsesPngExtension() throws Exception {
		JsonNode res = uploadUrl("image/png", MAX_SIZE, sub);
		assertThat(photoRepository.findById(res.get("photoId").asLong()).orElseThrow().getS3Key()).endsWith(".png");
	}

	@Test
	void uploadUrlRejectsUnsupportedContentType() throws Exception {
		postUploadUrl(Map.of("contentType", "image/gif", "size", 100), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.contentType").isString());
	}

	@Test
	void uploadUrlRejectsTooLargeOrEmptyOrMissingSize() throws Exception {
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", MAX_SIZE + 1), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.size").isString());
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", 0), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.size").isString());
		postUploadUrl(Map.of("contentType", "image/jpeg"), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.size").isString());
		postUploadUrl(Map.of("size", 100), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.contentType").isString());
		assertThat(photoRepository.findAll()).noneMatch(p -> p.getUserId().equals(me.getId()));
	}

	@Test
	void uploadUrlWithoutProfileIs403() throws Exception {
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", 100), UUID.randomUUID())
				.andExpect(status().isForbidden());
	}

	// ---- アップロード完了 ----

	@Test
	void putThenCompleteMarksUploaded() throws Exception {
		JsonNode res = uploadUrl("image/jpeg", 2048, sub);
		long photoId = res.get("photoId").asLong();
		// 申告（2048）と違っても、10MB 以下なら実際のサイズで登録する
		assertThat(put(res.get("uploadUrl").asString(), "image/jpeg", new byte[1500])).isEqualTo(200);

		complete(photoId, sub).andExpect(status().isNoContent());

		SaunaPhoto photo = photoRepository.findById(photoId).orElseThrow();
		assertThat(photo.getStatus()).isEqualTo(PhotoStatus.UPLOADED);
		assertThat(photo.getFileSize()).isEqualTo(1500);

		// 何度呼んでも同じ結果
		complete(photoId, sub).andExpect(status().isNoContent());
		assertThat(photoRepository.findById(photoId).orElseThrow().getStatus()).isEqualTo(PhotoStatus.UPLOADED);
	}

	@Test
	void completeWithoutFileIs400() throws Exception {
		long photoId = uploadUrl("image/jpeg", 100, sub).get("photoId").asLong();

		complete(photoId, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());
		assertThat(photoRepository.findById(photoId).orElseThrow().getStatus()).isEqualTo(PhotoStatus.PENDING);
	}

	@Test
	void completeWithTooLargeFileIs400AndDeletesObject() throws Exception {
		JsonNode res = uploadUrl("image/jpeg", MAX_SIZE, sub);
		long photoId = res.get("photoId").asLong();
		String key = photoRepository.findById(photoId).orElseThrow().getS3Key();
		assertThat(put(res.get("uploadUrl").asString(), "image/jpeg", new byte[MAX_SIZE + 1])).isEqualTo(200);
		assertThat(storageService.head(key)).isPresent();

		complete(photoId, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());

		assertThat(storageService.head(key)).isEmpty();
		assertThat(photoRepository.findById(photoId).orElseThrow().getStatus()).isEqualTo(PhotoStatus.PENDING);
	}

	@Test
	void completeWithWrongContentTypeIs400AndDeletesObject() throws Exception {
		long photoId = uploadUrl("image/png", 100, sub).get("photoId").asLong();
		String key = photoRepository.findById(photoId).orElseThrow().getS3Key();
		// 署名付きURLは Content-Type も署名するので、別の形式のファイルは S3Client で直接置く
		s3Client.putObject(p -> p.bucket(s3Properties.bucket()).key(key).contentType("image/jpeg"),
				RequestBody.fromBytes(new byte[100]));

		complete(photoId, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());

		assertThat(storageService.head(key)).isEmpty();
		assertThat(photoRepository.findById(photoId).orElseThrow().getStatus()).isEqualTo(PhotoStatus.PENDING);
	}

	@Test
	void completeOthersPhotoIs404AndKeepsIt() throws Exception {
		UUID otherSub = UUID.randomUUID();
		userRepository.save(new User(otherSub, "となりの人"));
		JsonNode res = uploadUrl("image/jpeg", 100, otherSub);
		long othersPhotoId = res.get("photoId").asLong();
		String othersKey = photoRepository.findById(othersPhotoId).orElseThrow().getS3Key();
		assertThat(put(res.get("uploadUrl").asString(), "image/jpeg", new byte[100])).isEqualTo(200);

		complete(othersPhotoId, sub)
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString());

		assertThat(photoRepository.findById(othersPhotoId).orElseThrow().getStatus()).isEqualTo(PhotoStatus.PENDING);
		assertThat(storageService.head(othersKey)).isPresent();
	}

	@Test
	void completeMissingPhotoIs404() throws Exception {
		complete(Long.MAX_VALUE, sub).andExpect(status().isNotFound());
	}

	// ---- ヘルパー ----

	private ResultActions postUploadUrl(Map<String, Object> body, UUID subject) throws Exception {
		return mockMvc.perform(post("/api/photos/upload-url")
				.with(jwt().jwt(j -> j.subject(subject.toString())))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(new HashMap<>(body))));
	}

	/** 201 を確かめて、レスポンス {photoId, uploadUrl} を返す。置いたキーは後で消す。 */
	private JsonNode uploadUrl(String contentType, int size, UUID subject) throws Exception {
		String body = postUploadUrl(Map.of("contentType", contentType, "size", size), subject)
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.photoId").isNumber())
				.andExpect(jsonPath("$.uploadUrl").isString())
				.andReturn().getResponse().getContentAsString();
		JsonNode res = json.readTree(body);
		createdKeys.add(photoRepository.findById(res.get("photoId").asLong()).orElseThrow().getS3Key());
		return res;
	}

	private ResultActions complete(long photoId, UUID subject) throws Exception {
		return mockMvc.perform(post("/api/photos/{id}/complete", photoId)
				.with(jwt().jwt(j -> j.subject(subject.toString()))));
	}

	/** ブラウザと同じく、署名付きURLへ Content-Type だけを付けて PUT する。ステータスコードを返す。 */
	private int put(String url, String contentType, byte[] body) throws Exception {
		HttpRequest request = HttpRequest.newBuilder(URI.create(url))
				.header("Content-Type", contentType)
				.PUT(HttpRequest.BodyPublishers.ofByteArray(body))
				.build();
		return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
	}

	private void ensureBucket() {
		try {
			s3Client.headBucket(h -> h.bucket(s3Properties.bucket()));
		} catch (NoSuchBucketException e) {
			s3Client.createBucket(c -> c.bucket(s3Properties.bucket()));
		} catch (S3Exception e) {
			if (e.statusCode() != 404) {
				throw e;
			}
			s3Client.createBucket(c -> c.bucket(s3Properties.bucket()));
		}
	}
}
