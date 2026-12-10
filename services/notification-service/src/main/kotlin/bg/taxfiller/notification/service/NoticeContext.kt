package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.repository.CatalogueRepository
import bg.taxfiller.notification.repository.DeliveryRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import java.time.Clock
import java.util.UUID

/** An account's preferences as the domain sees them; the catalogue defaults when it never changed anything. */
class PreferenceReader(
    private val repository: PreferenceRepository,
    private val mapper: NoticeMapper,
) {
    fun of(accountId: UUID): AccountPreferences =
        mapper.toPreferences(accountId, repository.find(accountId), repository.settings(accountId))
}

/** What the request and the delivery services share: the catalogue, preferences, the delivery records, counters, time. */
data class NoticeContext(
    val catalogue: CatalogueRepository,
    val preferences: PreferenceReader,
    val deliveries: DeliveryRepository,
    val metrics: NoticeMetrics,
    val clock: Clock,
)
