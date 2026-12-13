package com.saunabiyori.photo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** PhotoCleanupService を app.photo-cleanup.interval ごとに動かす。app.photo-cleanup.enabled=false なら動かさない。 */
@Component
@EnableScheduling
@ConditionalOnProperty(name = "app.photo-cleanup.enabled", havingValue = "true", matchIfMissing = true)
public class PhotoCleanupScheduler {

	private static final Logger log = LoggerFactory.getLogger(PhotoCleanupScheduler.class);

	private final PhotoCleanupService cleanupService;

	public PhotoCleanupScheduler(PhotoCleanupService cleanupService) {
		this.cleanupService = cleanupService;
	}

	@Scheduled(fixedDelayString = "${app.photo-cleanup.interval}",
			initialDelayString = "${app.photo-cleanup.initial-delay}")
	public void run() {
		try {
			cleanupService.cleanup();
		} catch (RuntimeException e) {
			// DB に届かないなど。次の回でまた試す
			log.error("使われなかった写真の定期削除に失敗しました", e);
		}
	}
}
