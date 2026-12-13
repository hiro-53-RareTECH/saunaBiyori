package com.saunabiyori.photo;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SaunaPhotoRepository extends JpaRepository<SaunaPhoto, Long> {

	/** 他人の写真は見つからない扱い（404）にするため、必ず user_id でも絞る。 */
	Optional<SaunaPhoto> findByIdAndUserId(Long id, Long userId);

	/** 記録に紐づける写真。他人の写真は含まれない（見つからない扱い）。 */
	List<SaunaPhoto> findByIdInAndUserId(Collection<Long> ids, Long userId);

	/** 記録の写真を表示順（sort_order）で。記録は呼び出し側で user_id を確認済みのものを渡す。 */
	List<SaunaPhoto> findBySaunaRecordIdOrderBySortOrderAsc(Long saunaRecordId);

	/**
	 * 複数の記録の、指定した表示順の写真を1回のクエリで（一覧のサムネイル＝sort_order 0）。
	 * 記録は呼び出し側で user_id を確認済みのものを渡す。
	 */
	List<SaunaPhoto> findBySaunaRecordIdInAndSortOrder(Collection<Long> saunaRecordIds, short sortOrder);
}
