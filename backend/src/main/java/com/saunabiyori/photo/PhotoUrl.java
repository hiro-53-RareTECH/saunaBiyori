package com.saunabiyori.photo;

/** 記録のレスポンスの写真（docs/api.md の photos の要素）。url は表示用の署名付きURL。 */
public record PhotoUrl(Long id, String url) {
}
