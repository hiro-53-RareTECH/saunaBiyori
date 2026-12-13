package com.saunabiyori.record;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.BadRequestException;
import com.saunabiyori.common.NotFoundException;
import com.saunabiyori.photo.PhotoService;
import com.saunabiyori.photo.SaunaPhoto;
import com.saunabiyori.profile.User;
import com.saunabiyori.storage.StorageService;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SaunaRecordService {

	/** 一覧の1ページの件数（docs/api.md） */
	static final int PAGE_SIZE = 6;

	private final SaunaRecordRepository recordRepository;
	private final CurrentUserResolver currentUserResolver;
	private final PhotoService photoService;
	private final StorageService storageService;
	/** 日本時間（common/ClockConfig）。未来日の判定に使う */
	private final Clock clock;

	public SaunaRecordService(SaunaRecordRepository recordRepository, CurrentUserResolver currentUserResolver,
			PhotoService photoService, StorageService storageService, Clock clock) {
		this.recordRepository = recordRepository;
		this.currentUserResolver = currentUserResolver;
		this.photoService = photoService;
		this.storageService = storageService;
		this.clock = clock;
	}

	@Transactional
	public SaunaRecordResponse create(Jwt jwt, SaunaRecordRequest request) {
		User user = currentUserResolver.require(jwt);
		requireNotFuture(request.visitDay());
		// 使えない写真があれば、記録を保存する前に 400
		List<SaunaPhoto> photos = photoService.requireUsable(user.getId(), null, request.photoIds());
		SaunaRecord record = new SaunaRecord(user.getId());
		record.apply(request);
		recordRepository.save(record);
		photoService.attachToRecord(record.getId(), photos);
		return toResponse(record);
	}

	@Transactional(readOnly = true)
	public SaunaRecordResponse get(Jwt jwt, Long id) {
		User user = currentUserResolver.require(jwt);
		return toResponse(findOwn(id, user));
	}

	/** 編集。他人の記録・存在しない記録は 404。photoIds から外れた写真は DB と S3 から削除する（PhotoService.attachToRecord）。 */
	@Transactional
	public SaunaRecordResponse update(Jwt jwt, Long id, SaunaRecordRequest request) {
		User user = currentUserResolver.require(jwt);
		SaunaRecord record = findOwn(id, user);
		requireNotFuture(request.visitDay());
		// 使えない写真があれば、記録を変える前に 400
		List<SaunaPhoto> photos = photoService.requireUsable(user.getId(), record.getId(), request.photoIds());
		record.apply(request);
		photoService.attachToRecord(record.getId(), photos);
		// updated_at（@UpdateTimestamp）を反映した状態で返すため、ここで書き込む
		return toResponse(recordRepository.saveAndFlush(record));
	}

	/**
	 * 削除。写真の行は ON DELETE CASCADE で消えるので、S3 のキーを先に取っておき、コミット後に S3 から削除する。
	 * S3 の削除に失敗しても 204（ERROR ログに記録 id とキーを出し、孤立ファイルとして残る。docs/decisions.md #60）。
	 */
	@Transactional
	public void delete(Jwt jwt, Long id) {
		User user = currentUserResolver.require(jwt);
		SaunaRecord record = findOwn(id, user);
		List<String> photoKeys = photoService.s3KeysOf(record.getId());
		recordRepository.delete(record);
		storageService.deleteAfterCommit(photoKeys, "記録 id=" + record.getId() + " の削除");
	}

	/** お気に入りの登録・解除。何度呼んでも同じ結果になる（docs/decisions.md #9）。他人の記録・存在しない記録は 404。 */
	@Transactional
	public void setFavorite(Jwt jwt, Long id, boolean favorite) {
		User user = currentUserResolver.require(jwt);
		findOwn(id, user).setFavorite(favorite);
	}

	/**
	 * 一覧。page は1始まり。最後のページより大きいときは最後のページを返す（docs/decisions.md #53）。
	 * 0件のときは page=1・totalPages=0 の空のページ。
	 */
	@Transactional(readOnly = true)
	public SaunaRecordListResponse list(Jwt jwt, String sort, int page) {
		User user = currentUserResolver.require(jwt);
		RecordSort recordSort = RecordSort.from(sort);
		if (page < 1) {
			throw new BadRequestException("page", "ページの指定が正しくありません");
		}
		Page<SaunaRecord> result = findPage(user, recordSort, page);
		if (page > Math.max(result.getTotalPages(), 1)) {
			// 0件なら1ページ目（空）、それ以外は最後のページ
			result = findPage(user, recordSort, Math.max(result.getTotalPages(), 1));
		}
		// サムネイルはページの記録の分をまとめて1回のクエリで取る（N+1 にしない）
		Map<Long, String> thumbnails = photoService.thumbnailUrlsOf(
				result.getContent().stream().map(SaunaRecord::getId).toList());
		return SaunaRecordListResponse.of(result, thumbnails);
	}

	private Page<SaunaRecord> findPage(User user, RecordSort sort, int page) {
		return recordRepository.findByUserId(user.getId(), PageRequest.of(page - 1, PAGE_SIZE, sort.toSort()));
	}

	private SaunaRecordResponse toResponse(SaunaRecord record) {
		return SaunaRecordResponse.of(record, photoService.photosOf(record.getId()));
	}

	/** 他人の記録・存在しない記録は 404（403 にしない）。 */
	private SaunaRecord findOwn(Long id, User user) {
		return recordRepository.findByIdAndUserId(id, user.getId())
				.orElseThrow(() -> new NotFoundException("記録が見つかりません"));
	}

	private void requireNotFuture(LocalDate visitDay) {
		if (visitDay.isAfter(LocalDate.now(clock))) {
			throw new BadRequestException("visitDay", "未来の日付は選べません");
		}
	}
}
