package com.saunabiyori.profile;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, Long> {

	Optional<User> findByCognitoSub(UUID cognitoSub);

	boolean existsByCognitoSub(UUID cognitoSub);

	/** サウナ記録の件数。記録の Entity ができたら（2章）記録の Repository に移す。 */
	@Query(value = "SELECT count(*) FROM sauna_records WHERE user_id = :userId", nativeQuery = true)
	long countSaunaRecords(@Param("userId") Long userId);
}
