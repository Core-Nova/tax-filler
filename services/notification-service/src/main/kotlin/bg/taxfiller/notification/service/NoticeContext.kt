package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.FirmScope
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.repository.CatalogueRepository
import bg.taxfiller.notification.repository.DeliveryRepository
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.FirmSettingsRepository
import bg.taxfiller.notification.repository.MuteRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** An account's preferences as the domain sees them; the catalogue defaults when it never changed anything. */
class PreferenceReader(
    private val repository: PreferenceRepository,
    private val mapper: NoticeMapper,
    private val digests: DigestRepository,
) {
    fun of(accountId: UUID): AccountPreferences =
        mapper.toPreferences(accountId, repository.find(accountId), repository.settings(accountId), digests.find(accountId))
}

/** What an account chose in one firm (mutes, "urgent only") with the firm's own defaults; nothing without a firm (AF20). */
class FirmScopeReader(
    private val mutes: MuteRepository,
    private val settings: FirmSettingsRepository,
    private val mapper: NoticeMapper,
) {
    fun of(
        accountId: UUID,
        firmId: UUID?,
        now: Instant,
    ): FirmScope {
        if (firmId == null || firmId == NoticeCommand.NO_FIRM) return FirmScope.NONE
        return FirmScope(
            firmId,
            mutes.active(accountId, firmId, now).mapNotNull(mapper::toModel),
            settings.urgentOnly(accountId, firmId),
            mapper.toSettings(settings.defaults(firmId)),
        )
    }
}

/** What the request and the delivery services share: the catalogue, preferences, the delivery records, counters, time. */
data class NoticeContext(
    val catalogue: CatalogueRepository,
    val preferences: PreferenceReader,
    val deliveries: DeliveryRepository,
    val metrics: NoticeMetrics,
    val clock: Clock,
    val scopes: FirmScopeReader,
    val policy: DeliveryPolicy = DeliveryPolicy(),
)
