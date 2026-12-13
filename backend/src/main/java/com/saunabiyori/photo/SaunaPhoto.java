package com.saunabiyori.photo;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** sauna_photos テーブル。取得は必ず id と user_id で絞る（SaunaPhotoRepository.findByIdAndUserId）。 */
@Entity
@Table(name = "sauna_photos")
public class SaunaPhoto {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private Long userId;

	/** 記録の投稿前は null。記録の作成・編集で PhotoService.attachToRecord が設定する */
	@Column(name = "sauna_record_id")
	private Long saunaRecordId;

	@Column(name = "s3_key", nullable = false, unique = true, updatable = false)
	private String s3Key;

	@Column(name = "content_type", nullable = false, length = 50, updatable = false)
	private String contentType;

	/** 発行時は申告されたサイズ、complete 後は S3 上の実際のサイズ */
	@Column(name = "file_size", nullable = false)
	private int fileSize;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private PhotoStatus status = PhotoStatus.PENDING;

	@Column(name = "sort_order", nullable = false)
	private short sortOrder;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private OffsetDateTime createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private OffsetDateTime updatedAt;

	protected SaunaPhoto() {
	}

	public SaunaPhoto(Long userId, String s3Key, String contentType, int fileSize) {
		this.userId = userId;
		this.s3Key = s3Key;
		this.contentType = contentType;
		this.fileSize = fileSize;
	}

	/** S3 上に存在し、サイズと形式が正しいことを確かめた後に呼ぶ。 */
	public void markUploaded(int actualSize) {
		this.fileSize = actualSize;
		this.status = PhotoStatus.UPLOADED;
	}

	/** 記録に紐づけ、表示順（0 がサムネイル）を設定する。 */
	public void attachTo(Long recordId, int sortOrder) {
		this.saunaRecordId = recordId;
		this.sortOrder = (short) sortOrder;
	}

	public Long getId() {
		return id;
	}

	public Long getUserId() {
		return userId;
	}

	public Long getSaunaRecordId() {
		return saunaRecordId;
	}

	public String getS3Key() {
		return s3Key;
	}

	public String getContentType() {
		return contentType;
	}

	public int getFileSize() {
		return fileSize;
	}

	public PhotoStatus getStatus() {
		return status;
	}

	public short getSortOrder() {
		return sortOrder;
	}

	public OffsetDateTime getCreatedAt() {
		return createdAt;
	}

	public OffsetDateTime getUpdatedAt() {
		return updatedAt;
	}
}
