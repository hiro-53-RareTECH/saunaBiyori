package com.saunabiyori.common;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * application-aws.yml の DB 接続が、パスワードのローテーション後も再起動なしで続くこと（docs/decisions.md #78）。
 * Secrets Manager は偽の HTTP サーバー、DB は sauna_test に作った使い捨てのロールを使う。
 */
class DatabaseSecretRotationTest {

	private static final String SECRET_ARN =
			"arn:aws:secretsmanager:ap-northeast-1:123456789012:secret:test-AbCdEf";

	private final String dbUrl = env("TEST_DB_URL", "jdbc:postgresql://db:5432/sauna_test");
	private final String role = "rotation_" + UUID.randomUUID().toString().replace("-", "");
	private final AtomicInteger fetchCount = new AtomicInteger();
	private volatile String secretPassword = "first";
	private HttpServer secretsManager;

	@BeforeEach
	void setUp() throws Exception {
		admin("CREATE ROLE " + role + " LOGIN PASSWORD 'first'");
		System.setProperty("aws.accessKeyId", "dummy");
		System.setProperty("aws.secretAccessKey", "dummy");
		startSecretsManager();
	}

	@AfterEach
	void tearDown() throws Exception {
		if (secretsManager != null) {
			secretsManager.stop(0);
		}
		System.clearProperty("aws.accessKeyId");
		System.clearProperty("aws.secretAccessKey");
		admin("DROP ROLE " + role);
	}

	@Test
	void パスワードが変わっても_シークレットを取り直して新しい接続を作れる() {
		runner().run(context -> {
			DataSource dataSource = context.getBean(DataSource.class);
			assertThat(currentUser(dataSource)).isEqualTo(role);

			admin("ALTER ROLE " + role + " PASSWORD 'second'");
			secretPassword = "second";
			int before = fetchCount.get();

			assertThat(currentUser(dataSource)).isEqualTo(role);
			assertThat(fetchCount.get()).isGreaterThan(before);
		});
	}

	/** 起動後の接続の補充は Hikari もやり直すが、最初の接続は1回失敗すると起動エラーになる。 */
	@Test
	void DBのパスワードだけ先に変わったときに起動しても_シークレットが更新されるまで待って接続する() {
		runner().run(context -> {
			DataSource dataSource = context.getBean(DataSource.class);
			admin("ALTER ROLE " + role + " PASSWORD 'second'");

			var connecting = CompletableFuture.supplyAsync(() -> currentUser(dataSource));
			// 古いパスワードのまま、取り直しをくり返しているところで更新する
			waitUntilFetched(3);
			assertThat(connecting).isNotDone();
			secretPassword = "second";

			assertThat(connecting.get(30, TimeUnit.SECONDS)).isEqualTo(role);
		});
	}

	@Test
	void 接続先は環境変数DB_HOSTのsaunaデータベース() {
		new ApplicationContextRunner()
				.withInitializer(new ConfigDataApplicationContextInitializer())
				.withPropertyValues("spring.profiles.active=aws", "DB_HOST=db.example", "DB_SECRET_ARN=" + SECRET_ARN)
				.run(context -> assertThat(context.getEnvironment().getProperty("spring.datasource.url"))
						.isEqualTo("jdbc:aws-wrapper:postgresql://db.example:5432/sauna"));
	}

	/** application-aws.yml をそのまま使い、テスト環境に合わせて接続先だけ差し替える。 */
	private ApplicationContextRunner runner() {
		return new ApplicationContextRunner()
				.withInitializer(new ConfigDataApplicationContextInitializer())
				.withConfiguration(AutoConfigurations.of(DataSourceAutoConfiguration.class))
				.withPropertyValues(
						"spring.profiles.active=aws",
						"DB_HOST=unused",
						"DB_SECRET_ARN=" + SECRET_ARN,
						"spring.datasource.url=" + dbUrl.replaceFirst("^jdbc:", "jdbc:aws-wrapper:"),
						"spring.datasource.hikari.maximum-pool-size=1",
						// 破棄した接続をプールが先回りして補充すると、変更前のパスワードの接続が使われてしまう
						"spring.datasource.hikari.minimum-idle=0",
						"spring.datasource.hikari.data-source-properties.secretsManagerConnectRetryIntervalMs=100",
						"spring.datasource.hikari.data-source-properties.secretsManagerEndpoint=http://127.0.0.1:"
								+ secretsManager.getAddress().getPort());
	}

	/** プールの接続を使い終わったら破棄し、次は必ず新しい接続を作らせる。 */
	private static String currentUser(DataSource dataSource) {
		try (Connection connection = dataSource.getConnection();
				var rs = connection.createStatement().executeQuery("SELECT current_user")) {
			rs.next();
			String user = rs.getString(1);
			dataSource.unwrap(HikariDataSource.class).evictConnection(connection);
			return user;
		} catch (SQLException e) {
			throw new IllegalStateException(e);
		}
	}

	private void waitUntilFetched(int count) throws InterruptedException {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
		while (fetchCount.get() < count && System.nanoTime() < deadline) {
			Thread.sleep(50);
		}
		assertThat(fetchCount.get()).isGreaterThanOrEqualTo(count);
	}

	private void startSecretsManager() throws IOException {
		secretsManager = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		secretsManager.createContext("/", exchange -> {
			exchange.getRequestBody().readAllBytes();
			String body = """
					{"ARN":"%s","Name":"test","SecretString":"{\\"username\\":\\"%s\\",\\"password\\":\\"%s\\"}"}"""
					.formatted(SECRET_ARN, role, secretPassword);
			byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/x-amz-json-1.1");
			exchange.sendResponseHeaders(200, bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
			fetchCount.incrementAndGet();
		});
		secretsManager.start();
	}

	private void admin(String sql) throws SQLException {
		try (Connection connection = DriverManager.getConnection(
				dbUrl, env("DB_USERNAME", "sauna"), env("DB_PASSWORD", "sauna"));
				var statement = connection.createStatement()) {
			statement.execute(sql);
		}
	}

	private static String env(String name, String defaultValue) {
		String value = System.getenv(name);
		return value == null || value.isEmpty() ? defaultValue : value;
	}
}
