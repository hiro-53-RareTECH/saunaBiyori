package com.saunabiyori.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * プロフィール画像。S3 はモックにせず compose の s3 のテスト用バケットへ実際に PUT する（docs/decisions.md #61）。
 * 古い画像の S3 削除はコミット後に行うので、このクラスは @Transactional を付けない（データは @AfterEach で消す）。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ProfileImageControllerTest {

	static final int MAX_SIZE = 5_242_880;

	@Autowired
	MockMvc mockMvc;

	@Autowired
	UserRepository userRepository;

	@Autowired
	S3Client s3Client;

	@Autowired
	StorageService storageService;

	@Autowired
	S3Properties s3Properties;

	private final JsonMapper json = JsonMapper.builder().build();
	private final HttpClient http = HttpClient.newHttpClient();

	private final UUID sub = UUID.randomUUID();
	private final UUID otherSub = UUID.randomUUID();
	private User me;
	private User other;
	/** テストで S3 に置いた（かもしれない）キー。@AfterEach で消す */
	private final List<String> createdKeys = new ArrayList<>();

	@BeforeEach
	void setUp() {
		ensureBucket();
		me = userRepository.save(new User(sub, "さうな太郎"));
		other = userRepository.save(new User(otherSub, "となりの人"));
	}

	@AfterEach
	void cleanUp() {
		userRepository.deleteById(me.getId());
		userRepository.deleteById(other.getId());
		createdKeys.forEach(storageService::delete);
	}

	// ---- アップロードURL発行 ----

	@Test
	void uploadUrlReturns200WithKeyUnderOwnProfilePrefix() throws Exception {
		JsonNode res = uploadUrl("image/png", MAX_SIZE, sub);
		String key = res.get("key").asString();
		assertThat(key).startsWith("users/" + me.getId() + "/profile/").endsWith(".png");
		assertThat(res.get("uploadUrl").asString()).contains(key).contains("X-Amz-Signature=");
		// DB にはまだ保存しない
		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isNull();
	}

	@Test
	void uploadUrlRejectsUnsupportedTypeAndTooLargeSize() throws Exception {
		postUploadUrl(Map.of("contentType", "image/gif", "size", 100), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.contentType").isString());
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", MAX_SIZE + 1), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.size").isString());
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", 0), sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.size").isString());
	}

	@Test
	void withoutProfileIs403() throws Exception {
		postUploadUrl(Map.of("contentType", "image/jpeg", "size", 100), UUID.randomUUID())
				.andExpect(status().isForbidden());
	}

	// ---- 設定 ----

	@Test
	void putThenSetReturnsProfileImageUrl() throws Exception {
		String key = upload("image/jpeg", 1500, sub);

		setImage(key, sub)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.profileImageUrl").value(containsString(key)));

		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isEqualTo(key);
		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.profileImageUrl").value(containsString(key)));

		// 同じキーをもう一度設定しても同じ結果で、オブジェクトは消えない
		setImage(key, sub).andExpect(status().isOk());
		assertThat(storageService.head(key)).isPresent();
	}

	@Test
	void othersPrefixKeyIs400AndKeepsTheirObject() throws Exception {
		String othersKey = upload("image/jpeg", 100, otherSub);

		setImage(othersKey, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.key").isString());

		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isNull();
		assertThat(storageService.head(othersKey)).isPresent();
	}

	@Test
	void keysOutsideProfilePrefixAre400() throws Exception {
		String prefix = "users/" + me.getId() + "/profile/";
		for (String key : List.of(
				"users/" + me.getId() + "/photos/" + UUID.randomUUID() + ".jpg",
				prefix + "../../" + other.getId() + "/profile/" + UUID.randomUUID() + ".jpg",
				prefix + UUID.randomUUID() + ".gif")) {
			setImage(key, sub)
					.andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.errors.key").isString());
		}
	}

	@Test
	void keyNotInS3Is400() throws Exception {
		String key = uploadUrl("image/jpeg", 100, sub).get("key").asString();

		setImage(key, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());
		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isNull();
	}

	@Test
	void tooLargeFileIs400AndDeletesObject() throws Exception {
		String key = upload("image/jpeg", MAX_SIZE + 1, sub);

		setImage(key, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());

		assertThat(storageService.head(key)).isEmpty();
		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isNull();
	}

	@Test
	void wrongContentTypeIs400AndDeletesObject() throws Exception {
		String key = uploadUrl("image/png", 100, sub).get("key").asString();
		// 署名付きURLは Content-Type も署名するので、別の形式のファイルは S3Client で直接置く
		s3Client.putObject(p -> p.bucket(s3Properties.bucket()).key(key).contentType("image/jpeg"),
				RequestBody.fromBytes(new byte[100]));

		setImage(key, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.file").isString());

		assertThat(storageService.head(key)).isEmpty();
	}

	@Test
	void replacingImageDeletesOldObject() throws Exception {
		String oldKey = upload("image/jpeg", 100, sub);
		setImage(oldKey, sub).andExpect(status().isOk());
		String newKey = upload("image/png", 200, sub);

		setImage(newKey, sub).andExpect(status().isOk());

		assertThat(userRepository.findById(me.getId()).orElseThrow().getProfileImageKey()).isEqualTo(newKey);
		assertThat(storageService.head(oldKey)).isEmpty();
		assertThat(storageService.head(newKey)).isPresent();
	}

	// ---- 削除 ----

	@Test
	void deleteResetsToNullAndDeletesObject() throws Exception {
		String key = upload("image/jpeg", 100, sub);
		setImage(key, sub).andExpect(status().isOk());

		mockMvc.perform(delete("/api/profile/image").with(as(sub))).andExpect(status().isNoContent());

		assertThat(storageService.head(key)).isEmpty();
		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(jsonPath("$.profileImageUrl").value(nullValue()));

		// 画像がなくても 204（何度呼んでも同じ結果）
		mockMvc.perform(delete("/api/profile/image").with(as(sub))).andExpect(status().isNoContent());
	}

	@Test
	void deleteDoesNotTouchOthersImage() throws Exception {
		String othersKey = upload("image/jpeg", 100, otherSub);
		setImage(othersKey, otherSub).andExpect(status().isOk());

		mockMvc.perform(delete("/api/profile/image").with(as(sub))).andExpect(status().isNoContent());

		assertThat(userRepository.findById(other.getId()).orElseThrow().getProfileImageKey()).isEqualTo(othersKey);
		assertThat(storageService.head(othersKey)).isPresent();
	}

	// ---- ヘルパー ----

	private static RequestPostProcessor as(UUID subject) {
		return jwt().jwt(j -> j.subject(subject.toString()));
	}

	private ResultActions postUploadUrl(Map<String, Object> body, UUID subject) throws Exception {
		return mockMvc.perform(post("/api/profile/image/upload-url").with(as(subject))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(new HashMap<>(body))));
	}

	/** 200 を確かめて {key, uploadUrl} を返す。キーは後で消す。 */
	private JsonNode uploadUrl(String contentType, int size, UUID subject) throws Exception {
		String body = postUploadUrl(Map.of("contentType", contentType, "size", Math.min(size, MAX_SIZE)), subject)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.key").isString())
				.andExpect(jsonPath("$.uploadUrl").isString())
				.andReturn().getResponse().getContentAsString();
		JsonNode res = json.readTree(body);
		createdKeys.add(res.get("key").asString());
		return res;
	}

	/** URL を発行して実際に PUT し、キーを返す（申告は 5MB 以下にして、実物は size バイト）。 */
	private String upload(String contentType, int size, UUID subject) throws Exception {
		JsonNode res = uploadUrl(contentType, size, subject);
		HttpRequest request = HttpRequest.newBuilder(URI.create(res.get("uploadUrl").asString()))
				.header("Content-Type", contentType)
				.PUT(HttpRequest.BodyPublishers.ofByteArray(new byte[size]))
				.build();
		assertThat(http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(200);
		return res.get("key").asString();
	}

	private ResultActions setImage(String key, UUID subject) throws Exception {
		return mockMvc.perform(put("/api/profile/image").with(as(subject))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(Map.of("key", key))));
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
