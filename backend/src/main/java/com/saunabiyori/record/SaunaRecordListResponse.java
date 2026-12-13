package com.saunabiyori.record;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.domain.Page;

/** 一覧のレスポンス（docs/api.md）。page は実際に返したページ（1始まり）。 */
public record SaunaRecordListResponse(
		List<Item> records,
		int page,
		int size,
		long totalElements,
		int totalPages) {

	/** thumbnailUrl は写真がなければ null。写真は 3章で作るので、それまでは常に null。 */
	public record Item(
			Long id,
			String saunaName,
			LocalDate visitDay,
			String thumbnailUrl,
			BigDecimal saunaRoom,
			BigDecimal coldBath,
			BigDecimal relaxationArea,
			BigDecimal overallScore,
			boolean favorite,
			String feedback) {

		static Item of(SaunaRecord r) {
			return new Item(r.getId(), r.getSaunaName(), r.getVisitDay(), null, r.getSaunaRoom(), r.getColdBath(),
					r.getRelaxationArea(), r.getOverallScore(), r.isFavorite(), r.getFeedback());
		}
	}

	static SaunaRecordListResponse of(Page<SaunaRecord> page) {
		return new SaunaRecordListResponse(page.getContent().stream().map(Item::of).toList(),
				page.getNumber() + 1, page.getSize(), page.getTotalElements(), page.getTotalPages());
	}
}
