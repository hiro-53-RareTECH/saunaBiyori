package com.saunabiyori.record;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 記録の作成・編集のリクエスト（docs/api.md の入力ルール）。
 * 未来日のチェックは「今日」が必要なので SaunaRecordService で行う。
 */
public record SaunaRecordRequest(
		@NotBlank(message = "施設名を入力してください")
		@Size(max = 100, message = "施設名は100文字以内で入力してください")
		String saunaName,

		@NotNull(message = "訪問日を入力してください")
		LocalDate visitDay,

		// 写真は 3章で作る。それまでは空の配列だけを受け付ける（docs/decisions.md #50）
		@NotNull(message = "写真の指定が正しくありません")
		@Size(max = 0, message = "写真の追加は準備中です")
		List<Long> photoIds,

		@NotNull(message = "サウナ室の評価を入力してください")
		@DecimalMin(value = "1.0", message = "評価は1.0〜5.0で入力してください")
		@DecimalMax(value = "5.0", message = "評価は1.0〜5.0で入力してください")
		@Digits(integer = 1, fraction = 1, message = "評価は0.1刻みで入力してください")
		BigDecimal saunaRoom,

		@NotNull(message = "水風呂の評価を入力してください")
		@DecimalMin(value = "1.0", message = "評価は1.0〜5.0で入力してください")
		@DecimalMax(value = "5.0", message = "評価は1.0〜5.0で入力してください")
		@Digits(integer = 1, fraction = 1, message = "評価は0.1刻みで入力してください")
		BigDecimal coldBath,

		@NotNull(message = "休憩スペースの評価を入力してください")
		@DecimalMin(value = "1.0", message = "評価は1.0〜5.0で入力してください")
		@DecimalMax(value = "5.0", message = "評価は1.0〜5.0で入力してください")
		@Digits(integer = 1, fraction = 1, message = "評価は0.1刻みで入力してください")
		BigDecimal relaxationArea,

		@NotNull(message = "総合評価を入力してください")
		@DecimalMin(value = "1.0", message = "評価は1.0〜5.0で入力してください")
		@DecimalMax(value = "5.0", message = "評価は1.0〜5.0で入力してください")
		@Digits(integer = 1, fraction = 1, message = "評価は0.1刻みで入力してください")
		BigDecimal overallScore,

		@NotNull(message = "お気に入りの指定が正しくありません")
		Boolean favorite,

		@Size(max = 500, message = "感想は500文字以内で入力してください")
		String feedback) {
}
