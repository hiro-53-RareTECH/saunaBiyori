package com.saunabiyori.storage;

import java.net.URI;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/**
 * S3Client（Spring から S3 への操作）と S3Presigner（署名付きURLの発行）。
 * ローカルは compose の s3（SeaweedFS）にパス形式でアクセスする（docs/dev-environment.md）。
 */
@Configuration
@EnableConfigurationProperties(S3Properties.class)
public class S3Config {

	@Bean
	S3Client s3Client(S3Properties props) {
		var builder = S3Client.builder()
				.region(Region.of(props.region()))
				.credentialsProvider(credentials(props));
		if (props.hasEndpoint()) {
			builder.endpointOverride(URI.create(props.endpoint())).forcePathStyle(true);
		}
		return builder.build();
	}

	/** 署名にはホスト名が含まれるので、ブラウザから届く公開用のエンドポイントで作る。 */
	@Bean
	S3Presigner s3Presigner(S3Properties props) {
		var builder = S3Presigner.builder()
				.region(Region.of(props.region()))
				.credentialsProvider(credentials(props));
		if (props.hasPublicEndpoint()) {
			builder.endpointOverride(URI.create(props.publicEndpoint()))
					.serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build());
		}
		return builder.build();
	}

	private AwsCredentialsProvider credentials(S3Properties props) {
		if (props.hasStaticKeys()) {
			return StaticCredentialsProvider.create(AwsBasicCredentials.create(props.accessKey(), props.secretKey()));
		}
		return DefaultCredentialsProvider.builder().build();
	}
}
