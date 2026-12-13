package com.saunabiyori.record;

import com.saunabiyori.common.BadRequestException;
import java.util.Arrays;
import org.springframework.data.domain.Sort;

/**
 * 一覧の並び順（docs/api.md）。決めた値だけを受け付け、最後に id で並べて順番を確定させる。
 */
public enum RecordSort {
	NEW("new", Sort.by(Sort.Order.desc("visitDay"), Sort.Order.desc("id"))),
	OLD("old", Sort.by(Sort.Order.asc("visitDay"), Sort.Order.asc("id"))),
	RATING("rating", Sort.by(Sort.Order.desc("overallScore"), Sort.Order.desc("id"))),
	FAVORITE("favorite", Sort.by(Sort.Order.desc("favorite"), Sort.Order.desc("visitDay"), Sort.Order.desc("id")));

	private final String value;
	private final Sort sort;

	RecordSort(String value, Sort sort) {
		this.value = value;
		this.sort = sort;
	}

	public Sort toSort() {
		return sort;
	}

	/** クエリの値（new / old / rating / favorite）から。それ以外は 400。 */
	public static RecordSort from(String value) {
		return Arrays.stream(values())
				.filter(s -> s.value.equals(value))
				.findFirst()
				.orElseThrow(() -> new BadRequestException("sort", "並び順の指定が正しくありません"));
	}
}
