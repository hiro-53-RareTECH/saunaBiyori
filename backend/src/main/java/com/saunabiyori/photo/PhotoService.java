package com.saunabiyori.photo;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.BadRequestException;
import com.saunabiyori.common.NotFoundException;
import com.saunabiyori.profile.User;
import com.saunabiyori.storage.StorageService;
import com.saunabiyori.storage.StorageService.ObjectInfo;
import java.time.Duration;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 写真のアップロード（署名付きURLの発行と完了確認）。docs/api.md の「写真」。 */
@Service
public class PhotoService {

	/** 10MB（sauna_photos.file_size の CHECK と同じ） */
	static final long MAX_FILE_SIZE = 10_485_760;

	/** 署名付きURL（アップロード用）の有効期間 */
	static final Duration UPLOAD_URL_TTL = Duration.ofMinutes(5);

	/** 署名付きURL（表示用）の有効期間（docs/api.md） */
	static final Duration VIEW_URL_TTL = Duration.ofHours(1);

	/** 受け付ける形式と、S3 のキーの拡張子 */
	private static final Map<String, String> EXTENSIONS = Map.of("image/jpeg", "jpg", "image/png", "png");

	private final SaunaPhotoRepository photoRepository;
	private final CurrentUserResolver currentUserResolver;
	private final StorageService storageService;

	public PhotoService(SaunaPhotoRepository photoRepository, CurrentUserResolver currentUserResolver,
			StorageService storageService) {
		this.photoRepository = photoRepository;
		this.currentUserResolver = currentUserResolver;
		this.storageService = storageService;
	}

	/** PENDING で仮登録し、S3 へ直接 PUT するための署名付きURLを返す。キーはサーバーで決める。 */
	@Transactional
	public UploadUrlResponse createUploadUrl(Jwt jwt, UploadUrlRequest request) {
		User user = currentUserResolver.require(jwt);
		String extension = EXTENSIONS.get(request.contentType());
		if (extension == null) {
			throw new BadRequestException("contentType", "JPEG または PNG の画像を選んでください");
		}
		String key = "users/" + user.getId() + "/photos/" + UUID.randomUUID() + "." + extension;
		SaunaPhoto photo = photoRepository.save(
				new SaunaPhoto(user.getId(), key, request.contentType(), Math.toIntExact(request.size())));
		String uploadUrl = storageService.presignPut(key, request.contentType(), UPLOAD_URL_TTL);
		return new UploadUrlResponse(photo.getId(), uploadUrl);
	}

	/**
	 * アップロード完了。S3 の HeadObject で存在・サイズ・Content-Type を確認して UPLOADED にする。
	 * サイズ超過・形式違いのオブジェクトは S3 から削除してから 400（PENDING のまま。定期処理で行も消える）。
	 * 既に UPLOADED なら何もしない（何度呼んでも同じ結果）。他人の写真・存在しない写真は 404。
	 */
	@Transactional
	public void complete(Jwt jwt, Long id) {
		User user = currentUserResolver.require(jwt);
		SaunaPhoto photo = photoRepository.findByIdAndUserId(id, user.getId())
				.orElseThrow(() -> new NotFoundException("写真が見つかりません"));
		if (photo.getStatus() == PhotoStatus.UPLOADED) {
			return;
		}
		ObjectInfo object = storageService.head(photo.getS3Key())
				.orElseThrow(() -> new BadRequestException("file", "ファイルがアップロードされていません"));
		if (object.size() > MAX_FILE_SIZE) {
			storageService.delete(photo.getS3Key());
			throw new BadRequestException("file", "10MB以下のファイルを選んでください");
		}
		if (!photo.getContentType().equals(object.contentType())) {
			storageService.delete(photo.getS3Key());
			throw new BadRequestException("file", "ファイルの形式が正しくありません");
		}
		photo.markUploaded(Math.toIntExact(object.size()));
	}

	/**
	 * 記録の作成・編集で photoIds に指定できる写真か確認し、photoIds の順で返す。
	 * 使える写真は、自分の写真で UPLOADED、かつ他の記録に紐づいていないもの（編集時はこの記録のものも可）。
	 * 1枚でも使えなければ 400。記録を保存・変更する前に呼ぶ（400 のときに何も変えないため）。
	 *
	 * @param recordId 編集する記録の id。作成時は null
	 */
	@Transactional(readOnly = true)
	public List<SaunaPhoto> requireUsable(Long userId, Long recordId, List<Long> photoIds) {
		if (new HashSet<>(photoIds).size() != photoIds.size()) {
			throw new BadRequestException("photoIds", "同じ写真が重複しています");
		}
		Map<Long, SaunaPhoto> found = photoIds.isEmpty() ? Map.of()
				: photoRepository.findByIdInAndUserId(photoIds, userId).stream()
						.collect(Collectors.toMap(SaunaPhoto::getId, Function.identity()));
		return photoIds.stream().map(id -> {
			SaunaPhoto photo = found.get(id);
			// 他人の写真・存在しない写真・他の記録の写真は区別せずに同じエラーにする
			if (photo == null || (photo.getSaunaRecordId() != null && !photo.getSaunaRecordId().equals(recordId))) {
				throw new BadRequestException("photoIds", "選べない写真が含まれています");
			}
			if (photo.getStatus() != PhotoStatus.UPLOADED) {
				throw new BadRequestException("photoIds", "アップロードが完了していない写真があります");
			}
			return photo;
		}).toList();
	}

	/**
	 * requireUsable で確認した写真を、並び順（先頭がサムネイル。sort_order 0〜4）で記録に紐づける。
	 * この記録の写真で photos に含まれないものは、DB の行を削除し、S3 のオブジェクトはコミット後に削除する。
	 */
	@Transactional
	public void attachToRecord(Long recordId, List<SaunaPhoto> photos) {
		Set<Long> keep = photos.stream().map(SaunaPhoto::getId).collect(Collectors.toSet());
		List<SaunaPhoto> removed = photoRepository.findBySaunaRecordIdOrderBySortOrderAsc(recordId).stream()
				.filter(photo -> !keep.contains(photo.getId()))
				.toList();
		photoRepository.deleteAll(removed);
		storageService.deleteAfterCommit(removed.stream().map(SaunaPhoto::getS3Key).toList(),
				"記録 id=" + recordId + " の編集で外した写真");

		for (int i = 0; i < photos.size(); i++) {
			photos.get(i).attachTo(recordId, i);
		}
		photoRepository.flush();
	}

	/** 記録の写真の S3 キー（記録の削除で、行が CASCADE で消える前に取っておく）。記録は自分のものか確認済みのものを渡す。 */
	@Transactional(readOnly = true)
	public List<String> s3KeysOf(Long recordId) {
		return photoRepository.findBySaunaRecordIdOrderBySortOrderAsc(recordId).stream()
				.map(SaunaPhoto::getS3Key)
				.toList();
	}

	/** 記録の写真を表示順で、表示用の署名付きURLを付けて返す。記録は呼び出し側で自分のものか確認済みのものを渡す。 */
	@Transactional(readOnly = true)
	public List<PhotoUrl> photosOf(Long recordId) {
		return photoRepository.findBySaunaRecordIdOrderBySortOrderAsc(recordId).stream()
				.map(photo -> new PhotoUrl(photo.getId(), storageService.presignGet(photo.getS3Key(), VIEW_URL_TTL)))
				.toList();
	}

	/**
	 * 一覧のサムネイル（sort_order 0 の写真）の署名付きURLを、記録の id ごとに返す。写真がない記録は含まれない。
	 * ページの記録をまとめて1回のクエリで取る（記録ごとにクエリを投げない）。記録は自分のものか確認済みのものを渡す。
	 */
	@Transactional(readOnly = true)
	public Map<Long, String> thumbnailUrlsOf(Collection<Long> recordIds) {
		if (recordIds.isEmpty()) {
			return Map.of();
		}
		return photoRepository.findBySaunaRecordIdInAndSortOrder(recordIds, (short) 0).stream()
				.collect(Collectors.toMap(SaunaPhoto::getSaunaRecordId,
						photo -> storageService.presignGet(photo.getS3Key(), VIEW_URL_TTL)));
	}
}
