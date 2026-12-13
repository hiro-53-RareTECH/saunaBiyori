package com.saunabiyori.record;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** sauna_records テーブル。取得は必ず id と user_id で絞る（SaunaRecordRepository.findByIdAndUserId）。 */
@Entity
@Table(name = "sauna_records")
public class SaunaRecord {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private Long userId;

	@Column(name = "sauna_name", nullable = false, length = 100)
	private String saunaName;

	@Column(name = "visit_day", nullable = false)
	private LocalDate visitDay;

	@Column(name = "sauna_room", nullable = false, precision = 2, scale = 1)
	private BigDecimal saunaRoom;

	@Column(name = "cold_bath", nullable = false, precision = 2, scale = 1)
	private BigDecimal coldBath;

	@Column(name = "relaxation_area", nullable = false, precision = 2, scale = 1)
	private BigDecimal relaxationArea;

	@Column(name = "overall_score", nullable = false, precision = 2, scale = 1)
	private BigDecimal overallScore;

	@Column(nullable = false)
	private boolean favorite;

	@Column(length = 500)
	private String feedback;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private OffsetDateTime createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private OffsetDateTime updatedAt;

	protected SaunaRecord() {
	}

	public SaunaRecord(Long userId) {
		this.userId = userId;
	}

	/** 入力内容を反映する（作成・編集で共通）。 */
	public void apply(SaunaRecordRequest request) {
		this.saunaName = request.saunaName();
		this.visitDay = request.visitDay();
		this.saunaRoom = request.saunaRoom();
		this.coldBath = request.coldBath();
		this.relaxationArea = request.relaxationArea();
		this.overallScore = request.overallScore();
		this.favorite = request.favorite();
		// 空の感想は「なし」として保存する
		this.feedback = request.feedback() == null || request.feedback().isEmpty() ? null : request.feedback();
	}

	/** お気に入りの登録・解除（PUT / DELETE /api/sauna-records/{id}/favorite）。 */
	public void setFavorite(boolean favorite) {
		this.favorite = favorite;
	}

	public Long getId() {
		return id;
	}

	public Long getUserId() {
		return userId;
	}

	public String getSaunaName() {
		return saunaName;
	}

	public LocalDate getVisitDay() {
		return visitDay;
	}

	public BigDecimal getSaunaRoom() {
		return saunaRoom;
	}

	public BigDecimal getColdBath() {
		return coldBath;
	}

	public BigDecimal getRelaxationArea() {
		return relaxationArea;
	}

	public BigDecimal getOverallScore() {
		return overallScore;
	}

	public boolean isFavorite() {
		return favorite;
	}

	public String getFeedback() {
		return feedback;
	}

	public OffsetDateTime getCreatedAt() {
		return createdAt;
	}

	public OffsetDateTime getUpdatedAt() {
		return updatedAt;
	}
}
