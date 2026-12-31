package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmErasureEventRecorder
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.FirmErasureTimes
import bg.taxfiller.identity.model.FirmErasureView
import bg.taxfiller.identity.model.ServiceReply
import bg.taxfiller.identity.repository.FirmErasureRepository
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Who hears about a request's progress and when. */
data class FirmErasurePace(
    val flags: FeatureFlags,
    val events: FirmErasureEventRecorder,
    val times: FirmErasureTimes,
)

/**
 * Carries a confirmed request through (V48, ADR 0007): asks the services once a day while it waits, starts it when the
 * waiting time is over and every expected service answered the present round without a reason, announces it again until
 * every one confirmed. A silent service, a reason or an old answer means: not yet. With `firm.data_erasure` off nothing
 * new starts; a deletion that already started is finished, as half a firm is worse than either.
 */
@Service
class FirmErasureProgressService(
    private val erasures: FirmErasureRepository,
    private val views: FirmErasureViews,
    private val start: FirmErasureStart,
    private val pace: FirmErasurePace,
    private val tx: TransactionTemplate,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmErasureProgressService::class.java)

    /** One pass of the job. Each request in a transaction of its own, so that one that fails does not hold up the others. */
    fun tick() {
        if (pace.flags.enabled(FeatureFlags.FIRM_ERASURE)) {
            erasures.inState(FirmErasureState.REQUESTED).forEach { step(it, ::expireWhenOld) }
            erasures.inState(FirmErasureState.WAITING).forEach { step(it, ::askOrStart) }
        }
        erasures.inState(FirmErasureState.STARTED).forEach { step(it, ::announceAgain) }
    }

    @Suppress("TooGenericExceptionCaught") // the next request must get its turn whatever happened to this one
    private fun step(
        seen: FirmErasure,
        work: (FirmErasure, Instant) -> Unit,
    ) {
        try {
            tx.executeWithoutResult {
                erasures.lock(seen.id)?.takeIf { it.state == seen.state }?.let { work(it, clock.instant()) }
            }
        } catch (e: RuntimeException) {
            log.error("deletion step failed request={} state={} error={}", seen.id, seen.state.code, e.javaClass.simpleName)
        }
    }

    private fun expireWhenOld(
        erasure: FirmErasure,
        now: Instant,
    ) {
        if (now.isBefore(erasure.requestedAt.plus(pace.times.confirmWithin))) return
        erasures.ended(erasure.id, FirmErasureState.EXPIRED, null, now)
        log.info("deletion expired unconfirmed request={}", erasure.id)
    }

    private fun askOrStart(
        erasure: FirmErasure,
        now: Instant,
    ) {
        if (isOlder(erasure.askedAt, pace.times.askEvery, now)) {
            val round = erasure.round + 1
            erasures.asked(erasure.id, round, now)
            pace.events.asked(erasure.copy(round = round), now)
            return
        }
        val waited = erasure.notBefore != null && !now.isBefore(erasure.notBefore)
        if (waited && views.allClear(erasure)) start.start(erasure, now)
    }

    private fun announceAgain(
        erasure: FirmErasure,
        now: Instant,
    ) {
        if (!isOlder(erasure.announcedAt, pace.times.announceEvery, now)) return
        val missing = views.missing(erasure)
        erasures.announced(erasure.id, now)
        pace.events.deleted(erasure, now)
        if (isOlder(erasure.startedAt, pace.times.overdueAfter, now)) {
            log.error("deletion incomplete request={} missing={}", erasure.id, missing)
        } else {
            log.info("deletion announced again request={} missing={}", erasure.id, missing)
        }
    }

    private fun isOlder(
        at: Instant?,
        than: Duration,
        now: Instant,
    ): Boolean = at == null || !now.isBefore(at.plus(than))

    /** What a service answered. Kept for an open request only; an unexpected service is ignored. */
    fun answered(answer: FirmErasureAnswered) {
        val reply = ServiceReply(answer.service, answer.round, answer.reasons, null, emptyMap(), emptyList())
        record(answer.requestId, answer.firmId to answer.clientId, answer.service) {
            if (it.state.isOpen) erasures.answer(it.id, reply, answer.occurredAt)
        }
    }

    /** A service deleted its part. Complete when every expected one did. A later word about what is kept replaces the first. */
    fun confirmed(done: FirmErasureCompleted) {
        val reply = ServiceReply(done.service, null, emptyList(), done.occurredAt, done.deleted, done.kept)
        record(done.requestId, done.firmId to done.clientId, done.service) {
            if (it.startedAt == null) {
                log.error("confirmation of a deletion that did not start request={} service={}", it.id, done.service)
            } else {
                erasures.confirm(it.id, reply)
                completeWhenAll(it)
            }
        }
    }

    private fun completeWhenAll(erasure: FirmErasure) {
        if (erasure.state != FirmErasureState.STARTED || views.missing(erasure).isNotEmpty()) return
        erasures.completed(erasure.id, clock.instant())
        log.info("deletion completed request={} firm={}", erasure.id, erasure.firmId)
    }

    private fun record(
        requestId: UUID,
        scope: Pair<UUID, UUID?>,
        service: String,
        work: (FirmErasure) -> Unit,
    ) {
        if (!views.isExpected(service)) {
            log.warn("deletion message of an unexpected service ignored service={}", service.take(MAX_NAME))
            return
        }
        tx.executeWithoutResult {
            val erasure = erasures.lock(requestId)
            if (erasure == null || erasure.firmId to erasure.clientId != scope) {
                log.warn("deletion message about an unknown request ignored service={}", service)
            } else {
                work(erasure)
            }
        }
    }

    /** For staff: the requests of [state], oldest first. */
    fun list(state: FirmErasureState): List<FirmErasureView> = erasures.inState(state).map(views::of)

    /** For staff: one request, also after the firm is gone. */
    fun get(id: UUID): FirmErasureView = erasures.find(id)?.let(views::of) ?: throw NotFoundException(FirmErasureRequestService.NOT_FOUND)

    private companion object {
        const val MAX_NAME = 64
    }
}
