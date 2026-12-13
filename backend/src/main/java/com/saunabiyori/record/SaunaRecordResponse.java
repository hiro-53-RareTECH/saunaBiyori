package com.saunabiyori.record;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 記録のレスポンス（docs/api.md の Record）。photos は sort_order 順で、url は署名付き。 */
public record SaunaRecordResponse(
		Long id,
		String saunaName,
		LocalDate visitDay,
		List<Photo> photos,
		BigDecimal saunaRoom,
		BigDecimal coldBath,
		BigDecimal relaxationArea,
		BigDecimal overallScore,
		boolean favorite,
		String feedback) {

	public record Photo(Long id, String url) {
	}

	/** 写真は 3章で作る。それまでは常に空の配列。 */
	static SaunaRecordResponse of(SaunaRecord record) {
		return new SaunaRecordResponse(record.getId(), record.getSaunaName(), record.getVisitDay(), List.of(),
				record.getSaunaRoom(), record.getColdBath(), record.getRelaxationArea(), record.getOverallScore(),
				record.isFavorite(), record.getFeedback());
	}
}
