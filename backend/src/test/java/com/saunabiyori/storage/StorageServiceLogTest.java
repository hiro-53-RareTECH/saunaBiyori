package com.saunabiyori.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.context.ActiveProfiles;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/**
 * S3 の削除に失敗したとき、例外にせず、context と残ったキーをすべて ERROR の1行に出すこと
 * （CloudWatch Logs で検索して手で消すため。docs/decisions.md #60）。
 * S3 はモックにせず、compose の s3 に存在しないバケットを指定して失敗させる。
 */
@SpringBootTest
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class StorageServiceLogTest {

	@Autowired
	S3Client s3Client;

	@Autowired
	S3Presigner s3Presigner;

	@Autowired
	S3Properties props;

	@Test
	void failedDeletesAreLoggedAsOneErrorWithContextAndAllKeys(CapturedOutput output) {
		S3Properties missingBucket = new S3Properties(props.region(), "no-such-bucket-" + UUID.randomUUID(),
				props.endpoint(), props.publicEndpoint(), props.accessKey(), props.secretKey());
		StorageService storage = new StorageService(s3Client, s3Presigner, missingBucket);
		List<String> keys = List.of("users/1/photos/" + UUID.randomUUID() + ".jpg",
				"users/1/photos/" + UUID.randomUUID() + ".png");

		// トランザクションの外なので、その場で削除する
		assertThatCode(() -> storage.deleteAfterCommit(keys, "記録 id=12 の削除")).doesNotThrowAnyException();

		String errorLine = output.getOut().lines()
				.filter(line -> line.contains("ERROR") && line.contains("S3 のオブジェクトを削除できませんでした"))
				.findFirst().orElseThrow();
		assertThat(errorLine).contains("記録 id=12 の削除", keys.get(0), keys.get(1));
	}
}
