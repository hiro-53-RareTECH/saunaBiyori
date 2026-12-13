package com.saunabiyori.record;

import com.saunabiyori.auth.CurrentUserResolver;
import com.saunabiyori.common.BadRequestException;
import com.saunabiyori.common.NotFoundException;
import com.saunabiyori.profile.User;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SaunaRecordService {

	private final SaunaRecordRepository recordRepository;
	private final CurrentUserResolver currentUserResolver;
	/** 日本時間（common/ClockConfig）。未来日の判定に使う */
	private final Clock clock;

	public SaunaRecordService(SaunaRecordRepository recordRepository, CurrentUserResolver currentUserResolver,
			Clock clock) {
		this.recordRepository = recordRepository;
		this.currentUserResolver = currentUserResolver;
		this.clock = clock;
	}

	@Transactional
	public SaunaRecordResponse create(Jwt jwt, SaunaRecordRequest request) {
		User user = currentUserResolver.require(jwt);
		requireNotFuture(request.visitDay());
		SaunaRecord record = new SaunaRecord(user.getId());
		record.apply(request);
		return SaunaRecordResponse.of(recordRepository.save(record));
	}

	@Transactional(readOnly = true)
	public SaunaRecordResponse get(Jwt jwt, Long id) {
		User user = currentUserResolver.require(jwt);
		return SaunaRecordResponse.of(findOwn(id, user));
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
