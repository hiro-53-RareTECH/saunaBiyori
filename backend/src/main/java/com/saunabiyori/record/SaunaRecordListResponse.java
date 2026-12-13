package com.saunabiyori.record;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.Page;

/** 一覧のレスポンス（docs/api.md）。page は実際に返したページ（1始まり）。 */
public record SaunaRecordListResponse(
		List<Item> records,
		int page,
		int size,
		long totalElements,
		int totalPages) {

	/** thumbnailUrl は sort_order 0 の写真の署名付きURL（1時間有効）。写真がなければ null。 */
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

		static Item of(SaunaRecord r, String thumbnailUrl) {
			return new Item(r.getId(), r.getSaunaName(), r.getVisitDay(), thumbnailUrl, r.getSaunaRoom(), r.getColdBath(),
					r.getRelaxationArea(), r.getOverallScore(), r.isFavorite(), r.getFeedback());
		}
	}

	/** @param thumbnails 記録の id → サムネイルの署名付きURL（写真がない記録は含まれない） */
	static SaunaRecordListResponse of(Page<SaunaRecord> page, Map<Long, String> thumbnails) {
		return new SaunaRecordListResponse(
				page.getContent().stream().map(r -> Item.of(r, thumbnails.get(r.getId()))).toList(),
				page.getNumber() + 1, page.getSize(), page.getTotalElements(), page.getTotalPages());
	}
}
