package com.saunabiyori.profile;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.BadRequestException;
import com.saunabiyori.storage.ImageUploads;
import com.saunabiyori.storage.StorageService;
import com.saunabiyori.storage.StorageService.ObjectInfo;
import java.util.List;
import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * プロフィール画像（docs/api.md の「プロフィール」）。写真と同じ仕組み（docs/decisions.md #61・#62）。
 * アップロードしただけで設定しなかった画像は DB で追跡しないので S3 に残る（6章の孤立ファイルの掃除の対象）。
 */
@Service
public class ProfileImageService {

	/** 5MB */
	static final long MAX_FILE_SIZE = 5_242_880;

	private final CurrentUserResolver currentUserResolver;
	private final StorageService storageService;

	public ProfileImageService(CurrentUserResolver currentUserResolver, StorageService storageService) {
		this.currentUserResolver = currentUserResolver;
		this.storageService = storageService;
	}

	/** 表示用の署名付きURL。画像がなければ null */
	public String imageUrlOf(User user) {
		String key = user.getProfileImageKey();
		return key == null ? null : storageService.presignGet(key, ImageUploads.VIEW_URL_TTL);
	}

	/** S3 へ直接 PUT するための署名付きURL。キーはサーバーで決める。DB には何も保存しない。 */
	@Transactional(readOnly = true)
	public ProfileImageUploadUrlResponse createUploadUrl(Jwt jwt, ProfileImageUploadUrlRequest request) {
		User user = currentUserResolver.require(jwt);
		String extension = ImageUploads.extensionOf(request.contentType());
		if (extension == null) {
			throw new BadRequestException("contentType", "JPEG または PNG の画像を選んでください");
		}
		String key = prefixOf(user) + UUID.randomUUID() + "." + extension;
		return new ProfileImageUploadUrlResponse(key,
				storageService.presignPut(key, request.contentType(), ImageUploads.UPLOAD_URL_TTL));
	}

	/**
	 * 画像を設定する。key が自分のプレフィックスでない・S3 にない・5MB 超・形式違いは 400
	 * （5MB 超・形式違いは S3 からも削除する）。古い画像は DB のコミット後に S3 から削除する。
	 */
	@Transactional
	public ProfileImageResponse setImage(Jwt jwt, SetProfileImageRequest request) {
		User user = currentUserResolver.require(jwt);
		String key = request.key();
		String expectedType = ImageUploads.contentTypeOfKey(key);
		// 「../」などで他のプレフィックスを指せないよう、プレフィックスの後ろは UUID.拡張子 の形だけ認める
		if (!key.startsWith(prefixOf(user)) || expectedType == null
				|| !key.substring(prefixOf(user).length()).matches("[0-9a-f-]{36}\\.(jpg|png)")) {
			throw new BadRequestException("key", "選べない画像です");
		}
		String oldKey = user.getProfileImageKey();
		if (key.equals(oldKey)) {
			return new ProfileImageResponse(imageUrlOf(user));
		}
		ObjectInfo object = storageService.head(key)
				.orElseThrow(() -> new BadRequestException("file", "ファイルがアップロードされていません"));
		if (object.size() > MAX_FILE_SIZE) {
			storageService.delete(key);
			throw new BadRequestException("file", "5MB以下のファイルを選んでください");
		}
		if (!expectedType.equals(object.contentType())) {
			storageService.delete(key);
			throw new BadRequestException("file", "ファイルの形式が正しくありません");
		}
		user.changeProfileImageKey(key);
		if (oldKey != null) {
			storageService.deleteAfterCommit(List.of(oldKey), "ユーザー id=" + user.getId() + " のプロフィール画像の差し替え");
		}
		return new ProfileImageResponse(imageUrlOf(user));
	}

	/** 画像を外し、S3 のオブジェクトはコミット後に削除する。画像がなくても成功。 */
	@Transactional
	public void deleteImage(Jwt jwt) {
		User user = currentUserResolver.require(jwt);
		String oldKey = user.getProfileImageKey();
		if (oldKey == null) {
			return;
		}
		user.changeProfileImageKey(null);
		storageService.deleteAfterCommit(List.of(oldKey), "ユーザー id=" + user.getId() + " のプロフィール画像の削除");
	}

	private static String prefixOf(User user) {
		return "users/" + user.getId() + "/profile/";
	}
}
