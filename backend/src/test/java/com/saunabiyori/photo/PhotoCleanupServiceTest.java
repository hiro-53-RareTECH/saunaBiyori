package com.saunabiyori.photo;

import static org.assertj.core.api.Assertions.assertThat;

import com.saunabiyori.profile.User;
import com.saunabiyori.profile.UserRepository;
import com.saunabiyori.storage.S3Properties;
import com.saunabiyori.storage.StorageService;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;

/**
 * 使われなかった写真の定期削除（cleanup() を直接呼ぶ。テストでは定期実行しない）。
 * S3 の削除はコミット後に行うので @Transactional を付けない（データは @AfterEach で消す）。
 * 古い写真は created_at を書き換えて作る。sauna_test の他の古い写真も消えるので、件数ではなく自分の写真だけを確かめる。
 */
@SpringBootTest
@ActiveProfiles("test")
class PhotoCleanupServiceTest {

	@Autowired
	PhotoCleanupService cleanupService;

	@Autowired
	PhotoCleanupProperties props;

	@Autowired
	UserRepository userRepository;

	@Autowired
	SaunaPhotoRepository photoRepository;

	@Autowired
	JdbcClient jdbcClient;

	@Autowired
	S3Client s3Client;

	@Autowired
	StorageService storageService;

	@Autowired
	S3Properties s3Properties;

	private User me;
	private final List<String> keys = new ArrayList<>();

	private SaunaPhoto oldPending;
	private SaunaPhoto oldUnattached;
	private SaunaPhoto newPending;
	private SaunaPhoto newUnattached;
	private SaunaPhoto oldAttached;

	@BeforeEach
	void setUp() {
		ensureBucket();
		me = userRepository.save(new User(UUID.randomUUID(), "さうな太郎"));
		Duration old = props.retention().plusHours(1);

		oldPending = photo(false, old);
		oldUnattached = photo(true, old);
		newPending = photo(false, Duration.ZERO);
		newUnattached = photo(true, Duration.ZERO);
		oldAttached = photo(true, old);
		long recordId = insertRecord();
		jdbcClient.sql("UPDATE sauna_photos SET sauna_record_id = :recordId WHERE id = :id")
				.param("recordId", recordId).param("id", oldAttached.getId()).update();
	}

	@AfterEach
	void cleanUp() {
		// 記録・写真の行は users の ON DELETE CASCADE で消える
		userRepository.deleteById(me.getId());
		keys.forEach(storageService::delete);
	}

	@Test
	void deletesOldPendingAndUnattachedPhotosFromDbAndS3() {
		List<String> deleted = cleanupService.cleanup();

		assertThat(deleted).contains(oldPending.getS3Key(), oldUnattached.getS3Key())
				.doesNotContain(newPending.getS3Key(), newUnattached.getS3Key(), oldAttached.getS3Key());
		assertDeleted(oldPending);
		assertDeleted(oldUnattached);
		// 新しいもの（作成中の記録で使うかもしれない）と、記録に紐づいたものは残る
		assertKept(newPending);
		assertKept(newUnattached);
		assertKept(oldAttached);
	}

	@Test
	void runningTwiceInARowIsHarmless() {
		cleanupService.cleanup();
		List<String> second = cleanupService.cleanup();

		assertThat(second).doesNotContain(oldPending.getS3Key(), oldUnattached.getS3Key());
		assertDeleted(oldPending);
		assertDeleted(oldUnattached);
		assertKept(newPending);
		assertKept(newUnattached);
		assertKept(oldAttached);
	}

	/** 本番では Spring のタスクが2つ動くので、同時に実行されてもエラーにならず、同じ写真を2回処理しない。 */
	@Test
	void runningConcurrentlyIsHarmless() throws Exception {
		CountDownLatch start = new CountDownLatch(1);
		Callable<List<String>> task = () -> {
			start.await();
			return cleanupService.cleanup();
		};
		List<String> all = new ArrayList<>();
		try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
			Future<List<String>> a = executor.submit(task);
			Future<List<String>> b = executor.submit(task);
			start.countDown();
			all.addAll(a.get());
			all.addAll(b.get());
		}

		assertThat(all).containsOnlyOnce(oldPending.getS3Key(), oldUnattached.getS3Key());
		assertDeleted(oldPending);
		assertDeleted(oldUnattached);
		assertKept(newPending);
		assertKept(newUnattached);
		assertKept(oldAttached);
	}

	/** S3 にオブジェクトを置き、DB に行を作る。age だけ前に作成されたことにする。 */
	private SaunaPhoto photo(boolean uploaded, Duration age) {
		String key = "users/" + me.getId() + "/photos/" + UUID.randomUUID() + ".jpg";
		keys.add(key);
		s3Client.putObject(p -> p.bucket(s3Properties.bucket()).key(key).contentType("image/jpeg"),
				RequestBody.fromBytes(new byte[] { 1, 2, 3 }));
		SaunaPhoto photo = new SaunaPhoto(me.getId(), key, "image/jpeg", 3);
		if (uploaded) {
			photo.markUploaded(3);
		}
		photoRepository.save(photo);
		jdbcClient.sql("UPDATE sauna_photos SET created_at = :createdAt WHERE id = :id")
				.param("createdAt", OffsetDateTime.now().minus(age))
				.param("id", photo.getId())
				.update();
		return photo;
	}

	private long insertRecord() {
		return jdbcClient.sql("""
				INSERT INTO sauna_records
				  (user_id, sauna_name, visit_day, sauna_room, cold_bath, relaxation_area, overall_score)
				VALUES (:userId, '森のサウナ湯屋', DATE '2026-01-01', 4.5, 4.8, 4.3, 4.6)
				RETURNING id
				""")
				.param("userId", me.getId())
				.query(Long.class)
				.single();
	}

	private void assertDeleted(SaunaPhoto photo) {
		assertThat(photoRepository.findById(photo.getId())).isEmpty();
		assertThat(storageService.head(photo.getS3Key())).isEmpty();
	}

	private void assertKept(SaunaPhoto photo) {
		assertThat(photoRepository.findById(photo.getId())).isPresent();
		assertThat(storageService.head(photo.getS3Key())).isPresent();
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
