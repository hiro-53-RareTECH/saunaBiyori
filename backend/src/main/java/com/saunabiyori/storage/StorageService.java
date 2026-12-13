package com.saunabiyori.storage;

import java.time.Duration;
import java.util.Optional;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/** S3 の署名付きURL発行・存在確認・削除。キーはサーバーで決めたものだけを渡す。 */
@Service
public class StorageService {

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

	public record ObjectInfo(long size, String contentType) {
	}
}
