package com.saunabiyori.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ProfileControllerTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	UserRepository userRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	private final UUID sub = UUID.randomUUID();

	// ---- 認証 ----

	@Test
	void withoutTokenIs401WithMessage() throws Exception {
		mockMvc.perform(get("/api/profile"))
				.andExpect(status().isUnauthorized())
				.andExpect(header().string("WWW-Authenticate", "Bearer"))
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.errors").doesNotExist());
	}

	@Test
	void withMalformedTokenIs401WithMessage() throws Exception {
		// パースの段階で失敗するので JWKS は取りに行かない
		mockMvc.perform(get("/api/profile").header("Authorization", "Bearer not-a-jwt"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.message").isString());
	}

	@Test
	void postWithoutTokenIs401() throws Exception {
		mockMvc.perform(post("/api/profile").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"a\"}"))
				.andExpect(status().isUnauthorized());
		assertThat(userRepository.existsByCognitoSub(sub)).isFalse();
	}

	// ---- 作成・取得 ----

	@Test
	void getBeforeCreateIs404() throws Exception {
		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").isString());
	}

	@Test
	void postCreatesProfile() throws Exception {
		mockMvc.perform(createRequest("さうな太郎").with(as(sub)))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.id").isNumber())
				.andExpect(jsonPath("$.username").value("さうな太郎"))
				.andExpect(jsonPath("$.profileImageUrl").value(nullValue()))
				.andExpect(jsonPath("$.totalCount").value(0));

		User saved = userRepository.findByCognitoSub(sub).orElseThrow();
		assertThat(saved.getUsername()).isEqualTo("さうな太郎");
		assertThat(saved.getProfileImageKey()).isNull();
	}

	@Test
	void postTwiceIs409() throws Exception {
		mockMvc.perform(createRequest("さうな太郎").with(as(sub))).andExpect(status().isCreated());
		mockMvc.perform(createRequest("べつの名前").with(as(sub)))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.message").isString());
		assertThat(userRepository.findByCognitoSub(sub).orElseThrow().getUsername()).isEqualTo("さうな太郎");
	}

	@Test
	void getAfterCreateReturnsProfileWithRecordCount() throws Exception {
		User user = userRepository.save(new User(sub, "さうな太郎"));
		insertRecord(user.getId());
		insertRecord(user.getId());

		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(user.getId()))
				.andExpect(jsonPath("$.username").value("さうな太郎"))
				.andExpect(jsonPath("$.profileImageUrl").value(nullValue()))
				.andExpect(jsonPath("$.totalCount").value(2))
				.andExpect(jsonPath("$.email").doesNotExist());
	}

	// ---- 入力チェック ----

	@Test
	void emptyUsernameIs400() throws Exception {
		expectUsernameError("");
	}

	@Test
	void blankUsernameIs400() throws Exception {
		expectUsernameError("   ");
	}

	@Test
	void missingUsernameIs400() throws Exception {
		mockMvc.perform(post("/api/profile").with(as(sub)).contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.username").isString());
	}

	@Test
	void usernameOf51CharsIs400() throws Exception {
		expectUsernameError("あ".repeat(51));
	}

	@Test
	void usernameOf50CharsIsAccepted() throws Exception {
		mockMvc.perform(createRequest("あ".repeat(50)).with(as(sub)))
				.andExpect(status().isCreated());
	}

	@Test
	void malformedJsonIs400() throws Exception {
		mockMvc.perform(post("/api/profile").with(as(sub)).contentType(MediaType.APPLICATION_JSON).content("{"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").isString());
	}

	@Test
	void postStripsSurroundingSpaces() throws Exception {
		mockMvc.perform(createRequest("　" + "あ".repeat(50) + " ").with(as(sub)))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.username").value("あ".repeat(50)));
	}

	// ---- 編集 ----

	@Test
	void putUpdatesUsernameAndGetReflectsIt() throws Exception {
		User user = userRepository.save(new User(sub, "さうな太郎"));
		insertRecord(user.getId());

		mockMvc.perform(updateRequest("  ととのい花子　").with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(user.getId()))
				.andExpect(jsonPath("$.username").value("ととのい花子"))
				.andExpect(jsonPath("$.profileImageUrl").value(nullValue()))
				.andExpect(jsonPath("$.totalCount").doesNotExist());

		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.username").value("ととのい花子"))
				.andExpect(jsonPath("$.totalCount").value(1));
	}

	@Test
	void putWithBlankUsernameIs400() throws Exception {
		expectUpdateError("   ");
		expectUpdateError("　");
		expectUpdateError("");
	}

	@Test
	void putWithUsernameOf51CharsIs400() throws Exception {
		expectUpdateError("あ".repeat(51));
	}

	@Test
	void putWithMissingUsernameIs400() throws Exception {
		userRepository.save(new User(sub, "さうな太郎"));
		mockMvc.perform(put("/api/profile").with(as(sub)).contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.username").isString());
	}

	@Test
	void putWithUsernameOf50CharsIsAccepted() throws Exception {
		userRepository.save(new User(sub, "さうな太郎"));
		mockMvc.perform(updateRequest("あ".repeat(50)).with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.username").value("あ".repeat(50)));
	}

	@Test
	void putBeforeCreateIs403() throws Exception {
		mockMvc.perform(updateRequest("さうな太郎").with(as(sub)))
				.andExpect(status().isForbidden());
		assertThat(userRepository.existsByCognitoSub(sub)).isFalse();
	}

	@Test
	void putWithoutTokenIs401() throws Exception {
		mockMvc.perform(updateRequest("さうな太郎")).andExpect(status().isUnauthorized());
	}

	@Test
	void putDoesNotChangeOtherUsers() throws Exception {
		UUID other = UUID.randomUUID();
		userRepository.save(new User(other, "ほかの人"));
		userRepository.save(new User(sub, "さうな太郎"));

		mockMvc.perform(updateRequest("新しい名前").with(as(sub))).andExpect(status().isOk());

		assertThat(userRepository.findByCognitoSub(other).orElseThrow().getUsername()).isEqualTo("ほかの人");
	}

	private void expectUpdateError(String username) throws Exception {
		if (!userRepository.existsByCognitoSub(sub)) {
			userRepository.save(new User(sub, "さうな太郎"));
		}
		mockMvc.perform(updateRequest(username).with(as(sub)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.errors.username").isString());
		assertThat(userRepository.findByCognitoSub(sub).orElseThrow().getUsername()).isEqualTo("さうな太郎");
	}

	private static MockHttpServletRequestBuilder updateRequest(String username) {
		return put("/api/profile")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"username\":\"" + username + "\"}");
	}

	// ---- 他のユーザー ----

	@Test
	void otherUsersProfileIsNotVisible() throws Exception {
		UUID other = UUID.randomUUID();
		User otherUser = userRepository.save(new User(other, "ほかの人"));
		insertRecord(otherUser.getId());

		// 自分はまだ作成していないので、他人のプロフィールは返らず 404
		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.username").doesNotExist());

		// 自分が作成すると自分のものだけが返る（他人の記録は数えない）
		mockMvc.perform(createRequest("さうな太郎").with(as(sub))).andExpect(status().isCreated());
		mockMvc.perform(get("/api/profile").with(as(sub)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.username").value("さうな太郎"))
				.andExpect(jsonPath("$.totalCount").value(0));

		mockMvc.perform(get("/api/profile").with(as(other)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(otherUser.getId()))
				.andExpect(jsonPath("$.username").value("ほかの人"))
				.andExpect(jsonPath("$.totalCount").value(1));
	}

	private void expectUsernameError(String username) throws Exception {
		mockMvc.perform(createRequest(username).with(as(sub)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.errors.username").isString());
		assertThat(userRepository.existsByCognitoSub(sub)).isFalse();
	}

	private static MockHttpServletRequestBuilder createRequest(String username) {
		return post("/api/profile")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"username\":\"" + username + "\"}");
	}

	private static RequestPostProcessor as(UUID sub) {
		return jwt().jwt(j -> j.subject(sub.toString()).claim("token_use", "access"));
	}

	private void insertRecord(Long userId) {
		jdbcTemplate.update("""
				INSERT INTO sauna_records (user_id, sauna_name, visit_day, sauna_room, cold_bath, relaxation_area, overall_score)
				VALUES (?, 'テストの湯', CURRENT_DATE, 4.0, 4.0, 4.0, 4.0)
				""", userId);
	}
}
