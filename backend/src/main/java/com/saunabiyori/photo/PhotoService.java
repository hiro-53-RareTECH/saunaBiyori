package com.saunabiyori.photo;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.BadRequestException;
import com.saunabiyori.common.NotFoundException;
import com.saunabiyori.profile.User;
import com.saunabiyori.storage.StorageService;
import com.saunabiyori.storage.StorageService.ObjectInfo;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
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
}
