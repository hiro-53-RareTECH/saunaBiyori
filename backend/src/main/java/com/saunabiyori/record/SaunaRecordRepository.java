package com.saunabiyori.record;

import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SaunaRecordRepository extends JpaRepository<SaunaRecord, Long> {

	/** 他人の記録は見つからない扱い（404）にするため、必ず user_id でも絞る。 */
	Optional<SaunaRecord> findByIdAndUserId(Long id, Long userId);

	long countByUserId(Long userId);

	/** 一覧。並び順とページは Pageable で指定する（RecordSort）。 */
	Page<SaunaRecord> findByUserId(Long userId, Pageable pageable);
}
