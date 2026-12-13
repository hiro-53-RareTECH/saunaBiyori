package com.saunabiyori.record;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.saunabiyori.common.ClockConfig;
import com.saunabiyori.photo.PhotoStatus;
import com.saunabiyori.photo.SaunaPhoto;
import com.saunabiyori.photo.SaunaPhotoRepository;
import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
@Import(SaunaRecordControllerTest.FixedClock.class)
class SaunaRecordControllerTest {

	/**
	 * 現在時刻を 2026-12-12T15:30Z に固定する。UTC ではまだ 12日だが、日本時間では 13日 0:30。
	 * 「今日」が日本時間で決まることを確かめるため。
	 */
	static final Instant NOW = Instant.parse("2026-12-12T15:30:00Z");
	static final LocalDate TODAY_JST = LocalDate.of(2026, 12, 13);

	@TestConfiguration
	static class FixedClock {
		@Bean
		@Primary
		Clock fixedClock() {
			return Clock.fixed(NOW, ClockConfig.APP_ZONE);
		}
	}

	@Autowired
	MockMvc mockMvc;

	@Autowired
	UserRepository userRepository;

	@Autowired
	SaunaRecordRepository recordRepository;

	@Autowired
	SaunaPhotoRepository photoRepository;

	@Autowired
	EntityManagerFactory entityManagerFactory;

	private final JsonMapper json = JsonMapper.builder().build();

	private final UUID sub = UUID.randomUUID();
	private User me;

	@BeforeEach
	void createProfile() {
		me = userRepository.save(new User(sub, "さうな太郎"));
	}

	// ---- 作成 ----

	@Test
	void createReturns201WithRecord() throws Exception {
		Map<String, Object> body = validBody();
		body.put("favorite", true);

		create(body, sub)
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.id").isNumber())
				.andExpect(jsonPath("$.saunaName").value("森のサウナ湯屋"))
				.andExpect(jsonPath("$.visitDay").value("2026-12-01"))
				.andExpect(jsonPath("$.photos", hasSize(0)))
				.andExpect(jsonPath("$.saunaRoom").value(4.5))
				.andExpect(jsonPath("$.coldBath").value(4.8))
				.andExpect(jsonPath("$.relaxationArea").value(4.3))
				.andExpect(jsonPath("$.overallScore").value(4.6))
				.andExpect(jsonPath("$.favorite").value(true))
				.andExpect(jsonPath("$.feedback").value("薪の香りが心地よい"));

		List<SaunaRecord> saved = recordRepository.findAll().stream()
				.filter(r -> r.getUserId().equals(me.getId())).toList();
		assertThat(saved).hasSize(1);
		assertThat(saved.getFirst().getSaunaName()).isEqualTo("森のサウナ湯屋");
		assertThat(saved.getFirst().getOverallScore()).isEqualByComparingTo("4.6");
		assertThat(saved.getFirst().isFavorite()).isTrue();
	}

	@Test
	void createWithoutFeedbackSavesNull() throws Exception {
		Map<String, Object> body = validBody();
		body.remove("feedback");
		create(body, sub).andExpect(status().isCreated()).andExpect(jsonPath("$.feedback").value(nullValue()));

		body.put("feedback", "");
		create(body, sub).andExpect(status().isCreated()).andExpect(jsonPath("$.feedback").value(nullValue()));
	}

	@Test
	void createWithoutProfileIs403() throws Exception {
		create(validBody(), UUID.randomUUID())
				.andExpect(status().isForbidden())
				.andExpect(jsonPath("$.message").isString());
	}

	@Test
	void createWithoutTokenIs401() throws Exception {
		mockMvc.perform(post("/api/sauna-records").contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(validBody())))
				.andExpect(status().isUnauthorized());
	}

	// ---- 入力エラー（境界値） ----

	@Test
	void saunaNameBoundaries() throws Exception {
		expectFieldError("saunaName", "");
		expectFieldError("saunaName", "   ");
		expectFieldError("saunaName", "あ".repeat(101));
		expectFieldError("saunaName", null);
		expectAccepted("saunaName", "あ".repeat(100));
		expectAccepted("saunaName", "あ");
	}

	@Test
	void ratingBoundaries() throws Exception {
		for (String field : List.of("saunaRoom", "coldBath", "relaxationArea", "overallScore")) {
			expectFieldError(field, new BigDecimal("0.9"));
			expectFieldError(field, new BigDecimal("5.1"));
			expectFieldError(field, new BigDecimal("3.05"));
			expectFieldError(field, null);
			expectAccepted(field, new BigDecimal("1.0"));
			expectAccepted(field, new BigDecimal("5.0"));
		}
	}

	@Test
	void visitDayIsJudgedInJapanTime() throws Exception {
		// 日本時間の今日（UTC ではまだ前日）は受け付け、明日は不可
		expectAccepted("visitDay", TODAY_JST.toString());
		expectFieldError("visitDay", TODAY_JST.plusDays(1).toString());
		expectFieldError("visitDay", null);
	}

	@Test
	void feedbackBoundaries() throws Exception {
		expectFieldError("feedback", "あ".repeat(501));
		expectAccepted("feedback", "あ".repeat(500));
	}


	@Test
	void favoriteIsRequired() throws Exception {
		expectFieldError("favorite", null);
	}

	@Test
	void malformedRatingIs400() throws Exception {
		Map<String, Object> body = validBody();
		body.put("saunaRoom", "abc");
		create(body, sub).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
	}

	// ---- 写真（photoIds） ----

	@Test
	void createAttachesPhotosInGivenOrder() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		SaunaPhoto c = uploadedPhoto(me);
		Map<String, Object> body = validBody();
		body.put("photoIds", List.of(c.getId(), a.getId(), b.getId()));

		String res = create(body, sub)
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.photos[*].id").value(contains(c.getId().intValue(), a.getId().intValue(),
						b.getId().intValue())))
				.andExpect(jsonPath("$.photos[0].url").value(containsString(c.getS3Key())))
				.andExpect(jsonPath("$.photos[0].url").value(containsString("X-Amz-Signature=")))
				.andReturn().getResponse().getContentAsString();
		long id = json.readTree(res).get("id").asLong();

		assertThat(photosOfRecord(id)).containsExactly(c.getId(), a.getId(), b.getId());
		assertThat(sortOrderOf(c)).isEqualTo((short) 0);
		assertThat(sortOrderOf(a)).isEqualTo((short) 1);
		assertThat(sortOrderOf(b)).isEqualTo((short) 2);
	}

	@Test
	void photoIdsAcceptUpToFive() throws Exception {
		List<Long> five = new ArrayList<>();
		for (int i = 0; i < 5; i++) {
			five.add(uploadedPhoto(me).getId());
		}
		expectAccepted("photoIds", five);
	}

	@Test
	void sixPhotosIs400() throws Exception {
		List<Long> six = new ArrayList<>();
		for (int i = 0; i < 6; i++) {
			six.add(uploadedPhoto(me).getId());
		}
		expectFieldError("photoIds", six);
		assertThat(photoRepository.findAllById(six)).allMatch(p -> p.getSaunaRecordId() == null);
	}

	@Test
	void unusablePhotoIdsAre400AndNothingIsSaved() throws Exception {
		UUID other = UUID.randomUUID();
		User otherUser = userRepository.save(new User(other, "ほかの人"));
		SaunaPhoto mine = uploadedPhoto(me);
		SaunaPhoto others = uploadedPhoto(otherUser);
		SaunaPhoto pending = pendingPhoto(me);
		SaunaPhoto onAnotherRecord = uploadedPhoto(me);
		Map<String, Object> another = validBody();
		another.put("photoIds", List.of(onAnotherRecord.getId()));
		createAndGetId(another, sub);

		// 他人の写真・PENDING の写真・他の記録の写真・存在しない写真・重複・null の要素
		expectFieldError("photoIds", List.of(mine.getId(), others.getId()));
		expectFieldError("photoIds", List.of(mine.getId(), pending.getId()));
		expectFieldError("photoIds", List.of(mine.getId(), onAnotherRecord.getId()));
		expectFieldError("photoIds", List.of(mine.getId(), Long.MAX_VALUE));
		expectFieldError("photoIds", List.of(mine.getId(), mine.getId()));
		expectFieldError("photoIds", Arrays.asList(mine.getId(), null));
		expectFieldError("photoIds", null);

		// どの写真も紐づいていない（他の記録の写真は元の記録のまま）
		assertThat(photoRepository.findById(mine.getId()).orElseThrow().getSaunaRecordId()).isNull();
		assertThat(photoRepository.findById(others.getId()).orElseThrow().getSaunaRecordId()).isNull();
		assertThat(photoRepository.findById(onAnotherRecord.getId()).orElseThrow().getSaunaRecordId()).isNotNull();
	}

	@Test
	void getReturnsPhotosInSortOrder() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		Map<String, Object> body = validBody();
		body.put("photoIds", List.of(b.getId(), a.getId()));
		long id = createAndGetId(body, sub);

		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.photos[*].id").value(contains(b.getId().intValue(), a.getId().intValue())))
				.andExpect(jsonPath("$.photos[1].url").value(containsString(a.getS3Key())));
	}

	@Test
	void updateReordersPhotos() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		long id = createWithPhotos(a, b);

		Map<String, Object> body = editedBody();
		body.put("photoIds", List.of(b.getId(), a.getId()));
		update(id, body, sub)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.photos[*].id").value(contains(b.getId().intValue(), a.getId().intValue())));

		assertThat(photosOfRecord(id)).containsExactly(b.getId(), a.getId());
	}

	@Test
	void updateWithSamePhotoIdsKeepsPhotos() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		long id = createWithPhotos(a, b);

		Map<String, Object> body = editedBody();
		body.put("photoIds", List.of(a.getId(), b.getId()));
		update(id, body, sub)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.photos[*].id").value(contains(a.getId().intValue(), b.getId().intValue())));

		assertThat(photosOfRecord(id)).containsExactly(a.getId(), b.getId());
	}

	@Test
	void updateDeletesPhotosRemovedFromPhotoIds() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		long id = createWithPhotos(a, b);

		Map<String, Object> body = editedBody();
		body.put("photoIds", List.of(b.getId()));
		update(id, body, sub).andExpect(status().isOk()).andExpect(jsonPath("$.photos", hasSize(1)));

		assertThat(photoRepository.findById(a.getId())).isEmpty();
		assertThat(photosOfRecord(id)).containsExactly(b.getId());
		assertThat(sortOrderOf(b)).isEqualTo((short) 0);
	}

	@Test
	void updateWithUnusablePhotoIs400AndKeepsPhotos() throws Exception {
		UUID other = UUID.randomUUID();
		User otherUser = userRepository.save(new User(other, "ほかの人"));
		SaunaPhoto a = uploadedPhoto(me);
		long id = createWithPhotos(a);

		for (SaunaPhoto unusable : List.of(uploadedPhoto(otherUser), pendingPhoto(me))) {
			Map<String, Object> body = editedBody();
			body.put("photoIds", List.of(unusable.getId()));
			update(id, body, sub)
					.andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.errors.photoIds").isString());
		}
		// 記録も写真も変わっていない
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(jsonPath("$.saunaName").value("森のサウナ湯屋"))
				.andExpect(jsonPath("$.photos[*].id").value(contains(a.getId().intValue())));
	}

	@Test
	void updateOtherUsersRecordDoesNotTouchTheirPhotos() throws Exception {
		UUID other = UUID.randomUUID();
		User otherUser = userRepository.save(new User(other, "ほかの人"));
		SaunaPhoto theirs = uploadedPhoto(otherUser);
		Map<String, Object> body = validBody();
		body.put("photoIds", List.of(theirs.getId()));
		long othersId = createAndGetId(body, other);

		update(othersId, editedBody(), sub).andExpect(status().isNotFound());
		assertThat(photosOfRecord(othersId)).containsExactly(theirs.getId());
	}

	// ---- 閲覧 ----

	@Test
	void getReturnsOwnRecord() throws Exception {
		long id = createAndGetId(validBody(), sub);

		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(id))
				.andExpect(jsonPath("$.saunaName").value("森のサウナ湯屋"))
				.andExpect(jsonPath("$.visitDay").value("2026-12-01"))
				.andExpect(jsonPath("$.photos", hasSize(0)))
				.andExpect(jsonPath("$.saunaRoom").value(4.5))
				.andExpect(jsonPath("$.favorite").value(false))
				.andExpect(jsonPath("$.feedback").value("薪の香りが心地よい"));
	}

	@Test
	void otherUsersRecordIs404() throws Exception {
		UUID other = UUID.randomUUID();
		userRepository.save(new User(other, "ほかの人"));
		long othersId = createAndGetId(validBody(), other);

		mockMvc.perform(get("/api/sauna-records/{id}", othersId).with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.saunaName").doesNotExist());
	}

	@Test
	void missingRecordIs404() throws Exception {
		mockMvc.perform(get("/api/sauna-records/{id}", Long.MAX_VALUE).with(as(sub)))
				.andExpect(status().isNotFound());
	}

	@Test
	void nonNumericIdIs400() throws Exception {
		mockMvc.perform(get("/api/sauna-records/abc").with(as(sub)))
				.andExpect(status().isBadRequest());
	}

	@Test
	void getWithoutProfileIs403() throws Exception {
		long id = createAndGetId(validBody(), sub);
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(UUID.randomUUID())))
				.andExpect(status().isForbidden());
	}

	// ---- 一覧 ----

	/**
	 * 並び順の確認用の5件（id は A < B < C < D < E）。同じ訪問日・同じ評価・同じお気に入りを混ぜて、
	 * 最後の id で順番が決まることを確かめる。
	 */
	private void saveSortFixtures() {
		save(me, "A", "2026-12-01", "4.0", false);
		save(me, "B", "2026-12-01", "4.5", true);
		save(me, "C", "2026-11-20", "4.5", false);
		save(me, "D", "2026-12-05", "3.0", true);
		save(me, "E", "2026-11-20", "4.0", true);
	}

	@Test
	void listSortNewIsVisitDayDescThenIdDesc() throws Exception {
		saveSortFixtures();
		list("?sort=new").andExpect(jsonPath("$.records[*].saunaName").value(contains("D", "B", "A", "E", "C")));
	}

	@Test
	void listDefaultSortIsNew() throws Exception {
		saveSortFixtures();
		list("").andExpect(jsonPath("$.records[*].saunaName").value(contains("D", "B", "A", "E", "C")));
	}

	@Test
	void listSortOldIsVisitDayAscThenIdAsc() throws Exception {
		saveSortFixtures();
		list("?sort=old").andExpect(jsonPath("$.records[*].saunaName").value(contains("C", "E", "A", "B", "D")));
	}

	@Test
	void listSortRatingIsOverallScoreDescThenIdDesc() throws Exception {
		saveSortFixtures();
		list("?sort=rating").andExpect(jsonPath("$.records[*].saunaName").value(contains("C", "B", "E", "A", "D")));
	}

	@Test
	void listSortFavoriteIsFavoriteFirstThenVisitDayDescThenIdDesc() throws Exception {
		saveSortFixtures();
		list("?sort=favorite")
				.andExpect(jsonPath("$.records[*].saunaName").value(contains("D", "B", "E", "A", "C")));
	}

	@Test
	void listReturnsItemFields() throws Exception {
		long id = createAndGetId(validBody(), sub);
		list("")
				.andExpect(jsonPath("$.records", hasSize(1)))
				.andExpect(jsonPath("$.records[0].id").value(id))
				.andExpect(jsonPath("$.records[0].saunaName").value("森のサウナ湯屋"))
				.andExpect(jsonPath("$.records[0].visitDay").value("2026-12-01"))
				.andExpect(jsonPath("$.records[0].thumbnailUrl").value(nullValue()))
				.andExpect(jsonPath("$.records[0].saunaRoom").value(4.5))
				.andExpect(jsonPath("$.records[0].coldBath").value(4.8))
				.andExpect(jsonPath("$.records[0].relaxationArea").value(4.3))
				.andExpect(jsonPath("$.records[0].overallScore").value(4.6))
				.andExpect(jsonPath("$.records[0].favorite").value(false))
				.andExpect(jsonPath("$.records[0].feedback").value("薪の香りが心地よい"))
				.andExpect(jsonPath("$.records[0].photos").doesNotExist());
	}

	@Test
	void listThumbnailUrlIsSignedUrlOfSortOrderZeroPhoto() throws Exception {
		SaunaPhoto a = uploadedPhoto(me);
		SaunaPhoto b = uploadedPhoto(me);
		long id = createWithPhotos(b, a);

		list("")
				.andExpect(jsonPath("$.records[0].id").value(id))
				.andExpect(jsonPath("$.records[0].thumbnailUrl").value(containsString(b.getS3Key())))
				.andExpect(jsonPath("$.records[0].thumbnailUrl").value(containsString("X-Amz-Signature=")))
				.andExpect(jsonPath("$.records[0].thumbnailUrl").value(containsString("X-Amz-Expires=3600")));

		// 並べ替えたら、新しい先頭の写真になる
		Map<String, Object> body = editedBody();
		body.put("photoIds", List.of(a.getId(), b.getId()));
		update(id, body, sub).andExpect(status().isOk());
		list("").andExpect(jsonPath("$.records[0].thumbnailUrl").value(containsString(a.getS3Key())));
	}

	@Test
	void listThumbnailUrlIsNullForRecordWithoutPhotos() throws Exception {
		createWithPhotos(uploadedPhoto(me));
		createAndGetId(validBody(), sub);

		// 同じ訪問日なので id の大きい（写真なし）方が先
		list("")
				.andExpect(jsonPath("$.records", hasSize(2)))
				.andExpect(jsonPath("$.records[0].thumbnailUrl").value(nullValue()))
				.andExpect(jsonPath("$.records[1].thumbnailUrl").isString());
	}

	@Test
	void listDoesNotRunQueriesPerRecord() throws Exception {
		createWithPhotos(uploadedPhoto(me), uploadedPhoto(me));
		long withOne = countQueriesOfList();

		// 5件に増やしても、実行する SQL の数は変わらない。
		// 6件以上にしない（1ページ目が6件で埋まると、Spring Data が件数の COUNT を追加で実行するため）
		for (int i = 0; i < 4; i++) {
			createWithPhotos(uploadedPhoto(me), uploadedPhoto(me));
		}
		long withFive = countQueriesOfList();

		list("").andExpect(jsonPath("$.records[*].thumbnailUrl").value(everyItem(containsString("X-Amz-Signature="))));
		assertThat(withFive).isEqualTo(withOne);
	}

	@Test
	void listPagesBySix() throws Exception {
		// 訪問日をずらした7件（new では 7 → 1 の順）
		for (int i = 1; i <= 7; i++) {
			save(me, "記録" + i, "2026-11-0" + i, "3.0", false);
		}
		list("?page=1")
				.andExpect(jsonPath("$.records", hasSize(6)))
				.andExpect(jsonPath("$.records[0].saunaName").value("記録7"))
				.andExpect(jsonPath("$.page").value(1))
				.andExpect(jsonPath("$.size").value(6))
				.andExpect(jsonPath("$.totalElements").value(7))
				.andExpect(jsonPath("$.totalPages").value(2));
		list("?page=2")
				.andExpect(jsonPath("$.records[*].saunaName").value(contains("記録1")))
				.andExpect(jsonPath("$.page").value(2))
				.andExpect(jsonPath("$.totalPages").value(2));
	}

	@Test
	void listPageOutOfRangeReturnsLastPage() throws Exception {
		for (int i = 1; i <= 7; i++) {
			save(me, "記録" + i, "2026-11-0" + i, "3.0", false);
		}
		list("?page=99")
				.andExpect(jsonPath("$.page").value(2))
				.andExpect(jsonPath("$.records[*].saunaName").value(contains("記録1")))
				.andExpect(jsonPath("$.totalPages").value(2));
	}

	@Test
	void listWithNoRecordsReturnsEmptyFirstPage() throws Exception {
		list("?page=3")
				.andExpect(jsonPath("$.records", hasSize(0)))
				.andExpect(jsonPath("$.page").value(1))
				.andExpect(jsonPath("$.size").value(6))
				.andExpect(jsonPath("$.totalElements").value(0))
				.andExpect(jsonPath("$.totalPages").value(0));
	}

	@Test
	void listDoesNotIncludeOtherUsersRecords() throws Exception {
		User other = userRepository.save(new User(UUID.randomUUID(), "ほかの人"));
		save(other, "ほかの人の記録", "2026-12-10", "5.0", true);
		save(me, "自分の記録", "2026-12-01", "3.0", false);

		for (String sort : List.of("new", "old", "rating", "favorite")) {
			list("?sort=" + sort)
					.andExpect(jsonPath("$.records[*].saunaName").value(contains("自分の記録")))
					.andExpect(jsonPath("$.totalElements").value(1));
		}
	}

	@Test
	void listWithUnknownSortIs400() throws Exception {
		mockMvc.perform(get("/api/sauna-records?sort=popular").with(as(sub)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.errors.sort").isString());
		mockMvc.perform(get("/api/sauna-records?sort=NEW").with(as(sub)))
				.andExpect(status().isBadRequest());
	}

	@Test
	void listWithInvalidPageIs400() throws Exception {
		mockMvc.perform(get("/api/sauna-records?page=0").with(as(sub)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.page").isString());
		mockMvc.perform(get("/api/sauna-records?page=-1").with(as(sub)))
				.andExpect(status().isBadRequest());
		mockMvc.perform(get("/api/sauna-records?page=abc").with(as(sub)))
				.andExpect(status().isBadRequest());
	}

	@Test
	void listWithoutProfileIs403() throws Exception {
		mockMvc.perform(get("/api/sauna-records").with(as(UUID.randomUUID())))
				.andExpect(status().isForbidden());
	}

	// ---- 編集 ----

	private static Map<String, Object> editedBody() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("saunaName", "湖畔のサウナ");
		body.put("visitDay", TODAY_JST.toString());
		body.put("photoIds", List.of());
		body.put("saunaRoom", new BigDecimal("3.1"));
		body.put("coldBath", new BigDecimal("2.2"));
		body.put("relaxationArea", new BigDecimal("5.0"));
		body.put("overallScore", new BigDecimal("1.0"));
		body.put("favorite", true);
		body.put("feedback", "湖に飛び込めた");
		return body;
	}

	@Test
	void updateReturns200WithUpdatedRecord() throws Exception {
		long id = createAndGetId(validBody(), sub);

		update(id, editedBody(), sub)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(id))
				.andExpect(jsonPath("$.saunaName").value("湖畔のサウナ"))
				.andExpect(jsonPath("$.visitDay").value(TODAY_JST.toString()))
				.andExpect(jsonPath("$.photos", hasSize(0)))
				.andExpect(jsonPath("$.saunaRoom").value(3.1))
				.andExpect(jsonPath("$.coldBath").value(2.2))
				.andExpect(jsonPath("$.relaxationArea").value(5.0))
				.andExpect(jsonPath("$.overallScore").value(1.0))
				.andExpect(jsonPath("$.favorite").value(true))
				.andExpect(jsonPath("$.feedback").value("湖に飛び込めた"));

		// 閲覧しても変わっている
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.saunaName").value("湖畔のサウナ"))
				.andExpect(jsonPath("$.overallScore").value(1.0));
		assertThat(recordRepository.countByUserId(me.getId())).isEqualTo(1);
	}

	@Test
	void updateWithEmptyFeedbackSavesNull() throws Exception {
		long id = createAndGetId(validBody(), sub);
		Map<String, Object> body = editedBody();
		body.put("feedback", "");
		update(id, body, sub).andExpect(status().isOk()).andExpect(jsonPath("$.feedback").value(nullValue()));
	}

	@Test
	void updateWithInvalidInputIs400() throws Exception {
		long id = createAndGetId(validBody(), sub);
		Map<String, Object[]> invalid = new LinkedHashMap<>();
		invalid.put("saunaName", new Object[] { "", "あ".repeat(101), null });
		invalid.put("visitDay", new Object[] { TODAY_JST.plusDays(1).toString(), null });
		invalid.put("photoIds", new Object[] { List.of(Long.MAX_VALUE), List.of(1, 2, 3, 4, 5, 6), null });
		invalid.put("overallScore", new Object[] { new BigDecimal("0.9"), new BigDecimal("5.1"), null });
		invalid.put("favorite", new Object[] { null });
		invalid.put("feedback", new Object[] { "あ".repeat(501) });

		for (var entry : invalid.entrySet()) {
			for (Object value : entry.getValue()) {
				Map<String, Object> body = editedBody();
				body.put(entry.getKey(), value);
				update(id, body, sub)
						.andExpect(status().isBadRequest())
						.andExpect(jsonPath("$.message").isString())
						.andExpect(jsonPath("$.errors." + entry.getKey()).isString());
			}
		}
		// 変わっていない
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(jsonPath("$.saunaName").value("森のサウナ湯屋"));
	}

	@Test
	void updateOtherUsersRecordIs404() throws Exception {
		UUID other = UUID.randomUUID();
		userRepository.save(new User(other, "ほかの人"));
		long othersId = createAndGetId(validBody(), other);

		update(othersId, editedBody(), sub)
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.saunaName").doesNotExist());

		mockMvc.perform(get("/api/sauna-records/{id}", othersId).with(as(other)))
				.andExpect(jsonPath("$.saunaName").value("森のサウナ湯屋"))
				.andExpect(jsonPath("$.favorite").value(false));
	}

	@Test
	void updateMissingRecordIs404() throws Exception {
		update(Long.MAX_VALUE, editedBody(), sub).andExpect(status().isNotFound());
	}

	@Test
	void updateWithoutProfileIs403() throws Exception {
		long id = createAndGetId(validBody(), sub);
		update(id, editedBody(), UUID.randomUUID()).andExpect(status().isForbidden());
	}

	// ---- 削除 ----

	@Test
	void deleteReturns204AndRecordIsGone() throws Exception {
		long id = createAndGetId(validBody(), sub);

		mockMvc.perform(delete("/api/sauna-records/{id}", id).with(as(sub)))
				.andExpect(status().isNoContent())
				.andExpect(content().string(""));

		// 削除した記録を閲覧すると 404、もう一度削除しても 404
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub))).andExpect(status().isNotFound());
		mockMvc.perform(delete("/api/sauna-records/{id}", id).with(as(sub))).andExpect(status().isNotFound());
		assertThat(recordRepository.countByUserId(me.getId())).isZero();
	}

	@Test
	void deleteOtherUsersRecordIs404() throws Exception {
		UUID other = UUID.randomUUID();
		User otherUser = userRepository.save(new User(other, "ほかの人"));
		long othersId = createAndGetId(validBody(), other);

		mockMvc.perform(delete("/api/sauna-records/{id}", othersId).with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString());

		assertThat(recordRepository.countByUserId(otherUser.getId())).isEqualTo(1);
		mockMvc.perform(get("/api/sauna-records/{id}", othersId).with(as(other))).andExpect(status().isOk());
	}

	@Test
	void deleteMissingRecordIs404() throws Exception {
		mockMvc.perform(delete("/api/sauna-records/{id}", Long.MAX_VALUE).with(as(sub)))
				.andExpect(status().isNotFound());
	}

	@Test
	void deleteWithoutProfileIs403() throws Exception {
		long id = createAndGetId(validBody(), sub);
		mockMvc.perform(delete("/api/sauna-records/{id}", id).with(as(UUID.randomUUID())))
				.andExpect(status().isForbidden());
		assertThat(recordRepository.countByUserId(me.getId())).isEqualTo(1);
	}

	// ---- お気に入り ----

	@Test
	void addFavoriteReturns204AndIsIdempotent() throws Exception {
		long id = createAndGetId(validBody(), sub);

		// 2回続けて登録しても同じ結果（docs/decisions.md #9）
		for (int i = 0; i < 2; i++) {
			mockMvc.perform(put("/api/sauna-records/{id}/favorite", id).with(as(sub)))
					.andExpect(status().isNoContent())
					.andExpect(content().string(""));
			assertThat(favoriteOf(id)).isTrue();
		}
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub))).andExpect(jsonPath("$.favorite").value(true));
		list("?sort=new&page=1").andExpect(jsonPath("$.records[0].favorite").value(true));
	}

	@Test
	void removeFavoriteReturns204AndIsIdempotent() throws Exception {
		Map<String, Object> body = validBody();
		body.put("favorite", true);
		long id = createAndGetId(body, sub);

		for (int i = 0; i < 2; i++) {
			mockMvc.perform(delete("/api/sauna-records/{id}/favorite", id).with(as(sub)))
					.andExpect(status().isNoContent())
					.andExpect(content().string(""));
			assertThat(favoriteOf(id)).isFalse();
		}
		mockMvc.perform(get("/api/sauna-records/{id}", id).with(as(sub))).andExpect(jsonPath("$.favorite").value(false));
	}

	@Test
	void favoriteOnOtherUsersRecordIs404() throws Exception {
		UUID other = UUID.randomUUID();
		userRepository.save(new User(other, "ほかの人"));
		long notFavorite = createAndGetId(validBody(), other);
		Map<String, Object> body = validBody();
		body.put("favorite", true);
		long favorite = createAndGetId(body, other);

		mockMvc.perform(put("/api/sauna-records/{id}/favorite", notFavorite).with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString());
		mockMvc.perform(delete("/api/sauna-records/{id}/favorite", favorite).with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString());

		// 他人の記録は変わらない
		assertThat(favoriteOf(notFavorite)).isFalse();
		assertThat(favoriteOf(favorite)).isTrue();
	}

	@Test
	void favoriteOnMissingRecordIs404() throws Exception {
		mockMvc.perform(put("/api/sauna-records/{id}/favorite", Long.MAX_VALUE).with(as(sub)))
				.andExpect(status().isNotFound());
		mockMvc.perform(delete("/api/sauna-records/{id}/favorite", Long.MAX_VALUE).with(as(sub)))
				.andExpect(status().isNotFound());
	}

	@Test
	void favoriteWithoutProfileIs403() throws Exception {
		long id = createAndGetId(validBody(), sub);
		mockMvc.perform(put("/api/sauna-records/{id}/favorite", id).with(as(UUID.randomUUID())))
				.andExpect(status().isForbidden());
		assertThat(favoriteOf(id)).isFalse();
	}

	// ---- 補助 ----

	/** 一覧の取得1回で実行された SQL の数（Hibernate の statistics。test プロファイルで有効） */
	private long countQueriesOfList() throws Exception {
		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		statistics.clear();
		list("").andExpect(status().isOk());
		return statistics.getPrepareStatementCount();
	}

	/** complete 済みの写真の行（S3 のオブジェクトは置かない。DB だけで決まる動きの確認用） */
	private SaunaPhoto uploadedPhoto(User owner) {
		SaunaPhoto photo = pendingPhoto(owner);
		photo.markUploaded(1234);
		return photoRepository.saveAndFlush(photo);
	}

	private SaunaPhoto pendingPhoto(User owner) {
		return photoRepository.saveAndFlush(new SaunaPhoto(owner.getId(),
				"users/" + owner.getId() + "/photos/" + UUID.randomUUID() + ".jpg", "image/jpeg", 1234));
	}

	private long createWithPhotos(SaunaPhoto... photos) throws Exception {
		Map<String, Object> body = validBody();
		body.put("photoIds", Arrays.stream(photos).map(SaunaPhoto::getId).toList());
		return createAndGetId(body, sub);
	}

	/** 記録に紐づいている写真の id（sort_order 順） */
	private List<Long> photosOfRecord(long recordId) {
		return photoRepository.findBySaunaRecordIdOrderBySortOrderAsc(recordId).stream().map(SaunaPhoto::getId).toList();
	}

	private short sortOrderOf(SaunaPhoto photo) {
		SaunaPhoto saved = photoRepository.findById(photo.getId()).orElseThrow();
		assertThat(saved.getStatus()).isEqualTo(PhotoStatus.UPLOADED);
		return saved.getSortOrder();
	}

	private boolean favoriteOf(long id) {
		return recordRepository.findById(id).orElseThrow().isFavorite();
	}

	private ResultActions update(long id, Map<String, Object> body, UUID user) throws Exception {
		return mockMvc.perform(put("/api/sauna-records/{id}", id).with(as(user))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body)));
	}

	private ResultActions list(String query) throws Exception {
		return mockMvc.perform(get("/api/sauna-records" + query).with(as(sub))).andExpect(status().isOk());
	}

	/** 並び順のテスト用に、値を指定して直接保存する（id は保存した順に大きくなる） */
	private void save(User owner, String name, String visitDay, String overallScore, boolean favorite) {
		SaunaRecord record = new SaunaRecord(owner.getId());
		record.apply(new SaunaRecordRequest(name, LocalDate.parse(visitDay), List.of(), new BigDecimal("3.0"),
				new BigDecimal("3.0"), new BigDecimal("3.0"), new BigDecimal(overallScore), favorite, null));
		recordRepository.saveAndFlush(record);
	}

	private static Map<String, Object> validBody() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("saunaName", "森のサウナ湯屋");
		body.put("visitDay", "2026-12-01");
		body.put("photoIds", List.of());
		body.put("saunaRoom", new BigDecimal("4.5"));
		body.put("coldBath", new BigDecimal("4.8"));
		body.put("relaxationArea", new BigDecimal("4.3"));
		body.put("overallScore", new BigDecimal("4.6"));
		body.put("favorite", false);
		body.put("feedback", "薪の香りが心地よい");
		return body;
	}

	private ResultActions create(Map<String, Object> body, UUID user) throws Exception {
		return mockMvc.perform(post("/api/sauna-records").with(as(user))
				.contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(body)));
	}

	private long createAndGetId(Map<String, Object> body, UUID user) throws Exception {
		String res = create(body, user).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
		return json.readTree(res).get("id").asLong();
	}

	private void expectFieldError(String field, Object value) throws Exception {
		long before = recordRepository.countByUserId(me.getId());
		Map<String, Object> body = validBody();
		body.put(field, value);
		create(body, sub)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.errors." + field).isString());
		assertThat(recordRepository.countByUserId(me.getId())).as("%s=%s は保存されない", field, value)
				.isEqualTo(before);
	}

	private void expectAccepted(String field, Object value) throws Exception {
		Map<String, Object> body = validBody();
		body.put(field, value);
		create(body, sub).andExpect(status().isCreated());
	}

	private static RequestPostProcessor as(UUID sub) {
		return jwt().jwt(j -> j.subject(sub.toString()).claim("token_use", "access"));
	}
}
