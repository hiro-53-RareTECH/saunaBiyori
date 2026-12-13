package com.saunabiyori.record;

import com.saunabiyori.photo.PhotoUrl;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 記録のレスポンス（docs/api.md の Record）。photos は sort_order 順で、url は署名付き。 */
public record SaunaRecordResponse(
		Long id,
		String saunaName,
		LocalDate visitDay,
		List<PhotoUrl> photos,
		BigDecimal saunaRoom,
		BigDecimal coldBath,
		BigDecimal relaxationArea,
		BigDecimal overallScore,
		boolean favorite,
		String feedback) {

	static SaunaRecordResponse of(SaunaRecord record, List<PhotoUrl> photos) {
		return new SaunaRecordResponse(record.getId(), record.getSaunaName(), record.getVisitDay(), photos,
				record.getSaunaRoom(), record.getColdBath(), record.getRelaxationArea(), record.getOverallScore(),
				record.isFavorite(), record.getFeedback());
	}
}
