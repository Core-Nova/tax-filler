package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.Controls
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.repository.FirmSettingsRepository
import bg.taxfiller.notification.repository.MuteRepository
import java.time.Duration
import java.util.UUID

/**
 * Mutes and "urgent only" of one account in one firm (AF20). The firm is the caller's active firm, never a request
 * field, so nothing can be set for another firm. A mute names a client or a thread and may end by itself; a muted
 * source sends no push, SMS, Viber or e-mail, except urgent and security notices and mentions, and the in-app notice is
 * still recorded (see [DeliveryPolicy]).
 */
class ControlsService(
    private val context: NoticeContext,
    private val mutes: MuteRepository,
    private val settings: FirmSettingsRepository,
    private val mapper: NoticeMapper,
    private val tx: TransactionRunner,
) {
    fun view(
        accountId: UUID,
        firmId: UUID,
    ): Controls =
        Controls(
            firmId,
            settings.urgentOnly(accountId, firmId),
            mutes.active(accountId, firmId, context.clock.instant()).mapNotNull(mapper::toModel),
        )

    fun setUrgentOnly(
        accountId: UUID,
        firmId: UUID,
        on: Boolean,
    ): Controls {
        settings.setUrgentOnly(accountId, firmId, on, context.clock.instant())
        return view(accountId, firmId)
    }

    fun mute(
        accountId: UUID,
        firmId: UUID,
        mute: Mute,
    ): Controls {
        val now = context.clock.instant()
        if (mute.until != null && (mute.until <= now || mute.until > now.plus(MAX_MUTE))) {
            throw PreferenceRejectedException("invalid_until", "until")
        }
        tx.inTransaction {
            val active = mutes.active(accountId, firmId, now)
            val known = active.any { it.kind == mute.kind.code && it.sourceId == mute.sourceId }
            if (!known && active.size >= MAX_MUTES) throw PreferenceRejectedException("too_many_mutes", "sourceId")
            mutes.save(accountId, firmId, mapper.toEntity(mute), now)
        }
        return view(accountId, firmId)
    }

    /** False when that client or thread was not muted. */
    fun unmute(
        accountId: UUID,
        firmId: UUID,
        kind: MuteKind,
        sourceId: UUID,
    ): Boolean = mutes.remove(accountId, firmId, kind.code, sourceId)

    companion object {
        const val MAX_MUTES = 200
        val MAX_MUTE: Duration = Duration.ofDays(366)
    }
}
