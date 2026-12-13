package com.saunabiyori.photo;

import com.saunabiyori.storage.StorageService;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 使われなかった写真（PENDING のまま、または記録に紐づかないまま retention が過ぎたもの）を DB と S3 から削除する。
 * 本番では Spring のタスクが2つ動き、同時に実行されることがある（docs/decisions.md #60）。
 * 行の削除は1つの DELETE 文で行い、消した行のキーだけを S3 から消すので、同時に動いても同じ行を2回処理しない
 * （後から来た DELETE は、先に消された行を飛ばす）。S3 の削除は無いキーでもエラーにならない。
 */
@Service
@EnableConfigurationProperties(PhotoCleanupProperties.class)
public class PhotoCleanupService {

	private static final Logger log = LoggerFactory.getLogger(PhotoCleanupService.class);

	private final JdbcClient jdbcClient;
	private final StorageService storageService;
	private final PhotoCleanupProperties props;
	private final Clock clock;

	public PhotoCleanupService(JdbcClient jdbcClient, StorageService storageService, PhotoCleanupProperties props,
			Clock clock) {
		this.jdbcClient = jdbcClient;
		this.storageService = storageService;
		this.props = props;
		this.clock = clock;
	}

	/**
	 * 1回分の削除。DB の行を消し、コミット後に S3 のオブジェクトを消す。
	 *
	 * @return 削除した写真の S3 キー
	 */
	@Transactional
	public List<String> cleanup() {
		OffsetDateTime threshold = OffsetDateTime.now(clock).minus(props.retention());
		// 記録の作成と同時に動いても、PostgreSQL は更新された行の WHERE を評価し直すので、紐づいた写真は消さない
		List<String> keys = jdbcClient.sql("""
				DELETE FROM sauna_photos
				WHERE created_at < :threshold
				  AND (status = 'PENDING' OR sauna_record_id IS NULL)
				RETURNING s3_key
				""")
				.param("threshold", threshold)
				.query(String.class)
				.list();
		storageService.deleteAfterCommit(keys, "使われなかった写真の定期削除");
		log.info("使われなかった写真を削除しました: {}件（{} より前に作成）", keys.size(), threshold);
		return keys;
	}
}
