package com.saunabiyori.photo;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 使われなかった写真の定期削除の設定（application.yml の app.photo-cleanup）。
 *
 * @param enabled      定期実行するか（テストでは false にし、PhotoCleanupService.cleanup() を直接呼ぶ）
 * @param interval     実行の間隔（前回の終了から次の開始まで）
 * @param initialDelay 起動から最初の実行まで（デプロイが interval より頻繁でも動くように短くする）
 * @param retention    作成からこの時間が過ぎた、PENDING または記録に紐づいていない写真を削除する
 */
@ConfigurationProperties("app.photo-cleanup")
public record PhotoCleanupProperties(boolean enabled, Duration interval, Duration initialDelay, Duration retention) {
}
