package com.saunabiyori.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * S3 の設定（application.yml の app.s3）。
 * endpoint は Spring から S3 への接続先、publicEndpoint は署名付きURL（ブラウザが使う）のホスト。
 * 本番ではどちらも空で AWS の標準のエンドポイントを使う。キーが空なら AWS の標準の認証情報（タスクロール）を使う。
 */
@ConfigurationProperties("app.s3")
public record S3Properties(String region, String bucket, String endpoint, String publicEndpoint, String accessKey,
		String secretKey) {

	boolean hasEndpoint() {
		return endpoint != null && !endpoint.isBlank();
	}

	boolean hasPublicEndpoint() {
		return publicEndpoint != null && !publicEndpoint.isBlank();
	}

	boolean hasStaticKeys() {
		return accessKey != null && !accessKey.isBlank() && secretKey != null && !secretKey.isBlank();
	}
}
