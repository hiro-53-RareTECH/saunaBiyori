package com.saunabiyori.storage;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/** S3 の署名付きURL発行・存在確認・削除。キーはサーバーで決めたものだけを渡す。 */
@Service
public class StorageService {

	private static final Logger log = LoggerFactory.getLogger(StorageService.class);

	private final S3Client s3Client;
	private final S3Presigner s3Presigner;
	private final String bucket;

	public StorageService(S3Client s3Client, S3Presigner s3Presigner, S3Properties props) {
		this.s3Client = s3Client;
		this.s3Presigner = s3Presigner;
		this.bucket = props.bucket();
	}

	/**
	 * ブラウザから直接 PUT するための署名付きURL。署名に含めるヘッダーは Content-Type だけ。
	 * Content-Length は署名しないので、サイズはアップロード後に head() で確認する（docs/decisions.md #57）。
	 */
	public String presignPut(String key, String contentType, Duration expiresIn) {
		return s3Presigner.presignPutObject(p -> p
				.signatureDuration(expiresIn)
				.putObjectRequest(o -> o.bucket(bucket).key(key).contentType(contentType)))
				.url().toString();
	}

	/** 画像を表示するための署名付きURL（GET）。 */
	public String presignGet(String key, Duration expiresIn) {
		return s3Presigner.presignGetObject(p -> p
				.signatureDuration(expiresIn)
				.getObjectRequest(o -> o.bucket(bucket).key(key)))
				.url().toString();
	}

	/** オブジェクトのサイズと Content-Type。存在しなければ empty。 */
	public Optional<ObjectInfo> head(String key) {
		try {
			HeadObjectResponse res = s3Client.headObject(h -> h.bucket(bucket).key(key));
			return Optional.of(new ObjectInfo(res.contentLength(), res.contentType()));
		} catch (NoSuchKeyException e) {
			return Optional.empty();
		} catch (S3Exception e) {
			// HeadObject はボディがないので、存在しないときに NoSuchKey ではなく 404 の S3Exception になることがある
			if (e.statusCode() == 404) {
				return Optional.empty();
			}
			throw e;
		}
	}

	/** 削除。存在しなくてもエラーにしない（S3 の DeleteObject の仕様）。 */
	public void delete(String key) {
		s3Client.deleteObject(d -> d.bucket(bucket).key(key));
	}

	/**
	 * DB のトランザクションがコミットされた後に削除する（ロールバックされたら削除しない）。
	 * 削除の失敗は例外にせず、context（「記録 id=12 の削除」など）と残ったキーをすべて ERROR で1行に出す。
	 * DB の行はもうないので、残ったオブジェクトは孤立ファイルになる（ログで検索して手で消す。docs/decisions.md #60）。
	 * トランザクションの外で呼ばれたら、その場で削除する。
	 */
	public void deleteAfterCommit(Collection<String> keys, String context) {
		if (keys.isEmpty()) {
			return;
		}
		List<String> targets = List.copyOf(keys);
		if (!TransactionSynchronizationManager.isSynchronizationActive()) {
			deleteQuietly(targets, context);
			return;
		}
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCommit() {
				deleteQuietly(targets, context);
			}
		});
	}

	private void deleteQuietly(List<String> keys, String context) {
		List<String> failed = new ArrayList<>();
		RuntimeException firstError = null;
		for (String key : keys) {
			try {
				delete(key);
			} catch (RuntimeException e) {
				failed.add(key);
				if (firstError == null) {
					firstError = e;
				}
			}
		}
		if (!failed.isEmpty()) {
			log.error("S3 のオブジェクトを削除できませんでした（{}）。孤立ファイルとして残っています: keys={}", context, failed,
					firstError);
		}
	}

	public record ObjectInfo(long size, String contentType) {
	}
}
