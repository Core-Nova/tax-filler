package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.ExpectedFirmErasureServices
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.FirmErasureView
import bg.taxfiller.identity.model.ServiceErasureState
import bg.taxfiller.identity.model.ServiceReply
import bg.taxfiller.identity.model.ServiceStanding
import bg.taxfiller.identity.repository.FirmErasureRepository
import org.springframework.stereotype.Service

/**
 * Where every expected service stands (V48). A service that said nothing, or only something about an earlier round, is
 * missing; so is one that has no code for it yet. It never counts as clear or confirmed.
 */
@Service
class FirmErasureViews(
    private val erasures: FirmErasureRepository,
    private val expected: ExpectedFirmErasureServices,
) {
    fun of(erasure: FirmErasure): FirmErasureView {
        val replies = erasures.replies(erasure.id).associateBy { it.service }
        return FirmErasureView(erasure, expected.all.map { standing(erasure, it, replies[it]) })
    }

    /** Whether every other service answered the present round, and none named a reason. */
    fun allClear(erasure: FirmErasure): Boolean =
        erasure.round > 0 &&
            of(erasure).services.filter { it.reply.service in expected.others }.let { others ->
                others.size == expected.others.size && others.all { it.state == ServiceErasureState.CLEAR }
            }

    fun missing(erasure: FirmErasure): List<String> =
        of(erasure).services.filter { it.state != ServiceErasureState.CONFIRMED }.map { it.reply.service }

    fun isExpected(service: String): Boolean = service in expected.all

    private fun standing(
        erasure: FirmErasure,
        service: String,
        reply: ServiceReply?,
    ): ServiceStanding {
        val known = reply ?: ServiceReply(service, null, emptyList(), null, emptyMap(), emptyList())
        val state =
            when {
                known.confirmedAt != null -> ServiceErasureState.CONFIRMED
                known.reasons.isNotEmpty() && known.round == erasure.round -> ServiceErasureState.BLOCKED
                erasure.state == FirmErasureState.STARTED || known.round != erasure.round -> ServiceErasureState.MISSING
                else -> ServiceErasureState.CLEAR
            }
        return ServiceStanding(state, known)
    }
}
