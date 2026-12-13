package com.saunabiyori.profile;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** users テーブル。Cognito のユーザーとは cognito_sub（トークンの sub）で結びつける。 */
@Entity
@Table(name = "users")
public class User {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "cognito_sub", nullable = false, unique = true, updatable = false)
	private UUID cognitoSub;

	@Column(nullable = false, length = 50)
	private String username;

	@Column(name = "profile_image_key")
	private String profileImageKey;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private OffsetDateTime createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private OffsetDateTime updatedAt;

	protected User() {
	}

	public User(UUID cognitoSub, String username) {
		this.cognitoSub = cognitoSub;
		this.username = username;
	}

	public Long getId() {
		return id;
	}

	public UUID getCognitoSub() {
		return cognitoSub;
	}

	public String getUsername() {
		return username;
	}

	public String getProfileImageKey() {
		return profileImageKey;
	}

	public OffsetDateTime getCreatedAt() {
		return createdAt;
	}

	public void changeUsername(String username) {
		this.username = username;
	}

	/** null で画像なし */
	public void changeProfileImageKey(String profileImageKey) {
		this.profileImageKey = profileImageKey;
	}

	public OffsetDateTime getUpdatedAt() {
		return updatedAt;
	}
}
