package com.saunabiyori.record;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.saunabiyori.common.ClockConfig;
import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
	void photoIdsMustBeEmptyUntilPhotoFeature() throws Exception {
		expectFieldError("photoIds", List.of(1));
		expectFieldError("photoIds", null);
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

	// ---- 補助 ----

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
