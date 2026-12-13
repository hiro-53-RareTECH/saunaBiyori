package com.saunabiyori.record;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.saunabiyori.photo.SaunaPhoto;
import com.saunabiyori.photo.SaunaPhotoRepository;
import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import com.saunabiyori.storage.S3Properties;
import com.saunabiyori.storage.StorageService;
import java.util.LinkedHashMap;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import tools.jackson.databind.json.JsonMapper;

/**
 * 編集で photoIds から外した写真と、削除した記録の写真が、コミット後に S3 からも消えること。
 * S3 の削除はコミット後に行うので、このクラスは @Transactional を付けない（データは @AfterEach で消す）。
 * S3 は compose の s3 サービスのテスト用バケット（docs/decisions.md #57）。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RecordPhotoDeletionTest {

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
	private final UUID sub = UUID.randomUUID();
	private final UUID otherSub = UUID.randomUUID();
	private User me;
	private User other;
	private String otherKey;
	private String keptKey;
	private String removedKey;

	@BeforeEach
	void setUp() {
		ensureBucket();
		me = userRepository.save(new User(sub, "さうな太郎"));
		other = userRepository.save(new User(otherSub, "さうな花子"));
		otherKey = "users/" + other.getId() + "/photos/" + UUID.randomUUID() + ".jpg";
		keptKey = "users/" + me.getId() + "/photos/" + UUID.randomUUID() + ".jpg";
		removedKey = "users/" + me.getId() + "/photos/" + UUID.randomUUID() + ".jpg";
	}

	@AfterEach
	void cleanUp() {
		// 記録・写真の行は users の ON DELETE CASCADE で消える
		userRepository.deleteById(me.getId());
		userRepository.deleteById(other.getId());
		storageService.delete(keptKey);
		storageService.delete(removedKey);
		storageService.delete(otherKey);
	}

	@Test
	void removedPhotoIsDeletedFromS3AfterCommit() throws Exception {
		SaunaPhoto kept = uploadedPhoto(keptKey);
		SaunaPhoto removed = uploadedPhoto(removedKey);

		String res = mockMvc.perform(post("/api/sauna-records").with(as(sub))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body(List.of(kept.getId(), removed.getId())))))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		long id = json.readTree(res).get("id").asLong();

		mockMvc.perform(put("/api/sauna-records/{id}", id).with(as(sub))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body(List.of(kept.getId())))))
				.andExpect(status().isOk());

		assertThat(photoRepository.findById(removed.getId())).isEmpty();
		assertThat(storageService.head(removedKey)).isEmpty();
		// 残した写真はそのまま
		assertThat(photoRepository.findById(kept.getId())).isPresent();
		assertThat(storageService.head(keptKey)).isPresent();
	}

	@Test
	void rejectedUpdateDoesNotDeleteFromS3() throws Exception {
		SaunaPhoto kept = uploadedPhoto(keptKey);
		String res = mockMvc.perform(post("/api/sauna-records").with(as(sub))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body(List.of(kept.getId())))))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		long id = json.readTree(res).get("id").asLong();

		// 存在しない写真を指定した 400 では、外れたはずの写真も消さない
		mockMvc.perform(put("/api/sauna-records/{id}", id).with(as(sub))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body(List.of(Long.MAX_VALUE)))))
				.andExpect(status().isBadRequest());

		assertThat(photoRepository.findById(kept.getId())).isPresent();
		assertThat(storageService.head(keptKey)).isPresent();
	}

	@Test
	void deletedRecordPhotosAreDeletedFromS3AfterCommit() throws Exception {
		SaunaPhoto first = uploadedPhoto(keptKey);
		SaunaPhoto second = uploadedPhoto(removedKey);
		long id = createRecord(sub, List.of(first.getId(), second.getId()));

		mockMvc.perform(delete("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isNoContent());

		assertThat(photoRepository.findById(first.getId())).isEmpty();
		assertThat(photoRepository.findById(second.getId())).isEmpty();
		assertThat(storageService.head(keptKey)).isEmpty();
		assertThat(storageService.head(removedKey)).isEmpty();
	}

	@Test
	void deletingOthersRecordIsNotFoundAndKeepsTheirPhotos() throws Exception {
		SaunaPhoto theirs = uploadedPhoto(other, otherKey);
		long id = createRecord(otherSub, List.of(theirs.getId()));

		mockMvc.perform(delete("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isNotFound());

		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(otherSub)))
				.andExpect(status().isOk());
		assertThat(photoRepository.findById(theirs.getId())).isPresent();
		assertThat(storageService.head(otherKey)).isPresent();
	}

	private long createRecord(UUID owner, List<Long> photoIds) throws Exception {
		String res = mockMvc.perform(post("/api/sauna-records").with(as(owner))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body(photoIds))))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return json.readTree(res).get("id").asLong();
	}

	private SaunaPhoto uploadedPhoto(String key) {
		return uploadedPhoto(me, key);
	}

	private SaunaPhoto uploadedPhoto(User owner, String key) {
		s3Client.putObject(p -> p.bucket(s3Properties.bucket()).key(key).contentType("image/jpeg"),
				RequestBody.fromBytes(new byte[] { 1, 2, 3 }));
		SaunaPhoto photo = new SaunaPhoto(owner.getId(), key, "image/jpeg", 3);
		photo.markUploaded(3);
		return photoRepository.save(photo);
	}

	private static Map<String, Object> body(List<Long> photoIds) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("saunaName", "森のサウナ湯屋");
		body.put("visitDay", "2026-01-01");
		body.put("photoIds", photoIds);
		body.put("saunaRoom", "4.5");
		body.put("coldBath", "4.8");
		body.put("relaxationArea", "4.3");
		body.put("overallScore", "4.6");
		body.put("favorite", false);
		return body;
	}

	private static RequestPostProcessor as(UUID sub) {
		return jwt().jwt(j -> j.subject(sub.toString()).claim("token_use", "access"));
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
