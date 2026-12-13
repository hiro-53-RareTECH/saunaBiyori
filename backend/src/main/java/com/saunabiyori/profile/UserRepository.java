package com.saunabiyori.profile;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, Long> {

	Optional<User> findByCognitoSub(UUID cognitoSub);

	boolean existsByCognitoSub(UUID cognitoSub);
}
