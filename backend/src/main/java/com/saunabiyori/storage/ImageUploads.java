package com.saunabiyori.storage;

import java.time.Duration;
import java.util.Map;

/** 画像（写真・プロフィール画像）のアップロードで共通の決まり（docs/decisions.md #61）。 */
public final class ImageUploads {

	/** 署名付きURL（アップロード用）の有効期間 */
	public static final Duration UPLOAD_URL_TTL = Duration.ofMinutes(5);

	/** 署名付きURL（表示用）の有効期間（docs/api.md） */
	public static final Duration VIEW_URL_TTL = Duration.ofHours(1);

	/** 受け付ける形式と、S3 のキーの拡張子 */
	private static final Map<String, String> EXTENSIONS = Map.of("image/jpeg", "jpg", "image/png", "png");

	private ImageUploads() {
	}

	/** 受け付ける形式なら拡張子、そうでなければ null */
	public static String extensionOf(String contentType) {
		return contentType == null ? null : EXTENSIONS.get(contentType);
	}

	/** キーの拡張子から、アップロード時に署名した Content-Type を返す。分からなければ null */
	public static String contentTypeOfKey(String key) {
		return EXTENSIONS.entrySet().stream()
				.filter(e -> key.endsWith("." + e.getValue()))
				.map(Map.Entry::getKey)
				.findFirst().orElse(null);
	}
}
