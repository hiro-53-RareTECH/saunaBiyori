package com.saunabiyori.common;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 「今日」を決める時計。利用者は日本にいるので、日付の判定（未来日など）は日本時間で行う。
 * テストでは固定した時刻の Clock に差し替える。
 */
@Configuration
public class ClockConfig {

	public static final ZoneId APP_ZONE = ZoneId.of("Asia/Tokyo");

	@Bean
	Clock clock() {
		return Clock.system(APP_ZONE);
	}
}
