package com.saunabiyori.photo;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SaunaPhotoRepository extends JpaRepository<SaunaPhoto, Long> {

	/** 他人の写真は見つからない扱い（404）にするため、必ず user_id でも絞る。 */
	Optional<SaunaPhoto> findByIdAndUserId(Long id, Long userId);
}
