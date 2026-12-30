package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.ConsentRecordEntity
import bg.taxfiller.identity.event.ConsentEventRecorder
import bg.taxfiller.identity.model.AcceptedLegalVersions
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.ConsentDecision
import bg.taxfiller.identity.model.ConsentOverview
import bg.taxfiller.identity.model.ConsentRefusal
import bg.taxfiller.identity.model.ConsentRefusedException
import bg.taxfiller.identity.model.ConsentStatus
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.SignUpConsents
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.ConsentRepository
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.ZoneId
import java.util.UUID

/** What one consent request asks for: a decision on [purpose] at [version], made on [channel]. */
data class ConsentRequest(
    val purpose: String,
    val version: String,
    val decision: ConsentDecision,
    val channel: ConsentChannel,
)

/**
 * Records and reads the consents of an account (D15): an append-only history per purpose, the newest decision wins. Only
 * the configured purposes exist; a consent is given only to the version in force; a required purpose cannot be withdrawn
 * (the way out is deleting the account). Every recorded decision is announced as `user.consent_decided` through the
 * outbox in the same transaction (V13). Logs carry the account id and the purpose, never an address.
 */
@Service
class ConsentService(
    private val consents: ConsentRepository,
    private val users: AdminUserRepository,
    private val catalogue: ConsentCatalogue,
    private val clock: Clock,
    private val notices: LegalChangeNoticeRepository,
    private val events: ConsentEventRecorder,
) : SignUpConsents {
    private val log = LoggerFactory.getLogger(ConsentService::class.java)

    fun overview(userId: UUID): ConsentOverview {
        if (users.findById(userId) == null) throw ConsentRefusedException(ConsentRefusal.USER_NOT_FOUND)
        return overviewOf(userId)
    }

    /** Records [request] unless the newest decision on the purpose already says the same; answers the new overview. */
    @Transactional
    fun decide(
        userId: UUID,
        request: ConsentRequest,
    ): ConsentOverview {
        val purpose =
            catalogue.purposes().firstOrNull { it.key == request.purpose }
                ?: throw ConsentRefusedException(ConsentRefusal.UNKNOWN_PURPOSE)
        if (users.findById(userId) == null) throw ConsentRefusedException(ConsentRefusal.USER_NOT_FOUND)
        if (request.decision == ConsentDecision.GIVEN && request.version != purpose.currentVersion) {
            throw ConsentRefusedException(ConsentRefusal.OUTDATED_VERSION)
        }
        if (request.decision == ConsentDecision.WITHDRAWN && !purpose.withdrawable) {
            throw ConsentRefusedException(ConsentRefusal.WITHDRAWAL_NOT_ALLOWED)
        }
        val latest = consents.history(userId).firstOrNull { it.purpose == purpose.key }
        if (latest == null || latest.decision != request.decision.wire || latest.version != request.version) {
            val record = record(request)
            consents.append(userId, record)
            // V13: data owners follow the decision (filing-service deletes health answers on a withdrawal); same transaction
            events.decided(userId, record.purpose, record.version, record.decision, record.decidedAt)
            log.info(
                "consent recorded user={} purpose={} version={} decision={}",
                userId,
                purpose.key,
                request.version,
                request.decision.wire,
            )
        }
        return overviewOf(userId)
    }

    /** At sign-up (password or Google): the person accepted every required purpose at the version in force. */
    @Transactional
    override fun acceptAtSignUp(
        userId: UUID,
        channel: ConsentChannel,
    ) {
        catalogue.purposes().filter { it.required }.forEach { purpose ->
            consents.append(userId, record(ConsentRequest(purpose.key, purpose.currentVersion, ConsentDecision.GIVEN, channel)))
        }
    }

    /**
     * V15: the versions of the terms and the privacy notice the account accepted, for the verification e-mail: the newest
     * decision on the purpose that names each document, when it is a consent. Null when either is missing or withdrawn,
     * so the e-mail goes without the line rather than naming half of it.
     */
    override fun acceptedVersions(userId: UUID): AcceptedLegalVersions? {
        val history = consents.history(userId)
        val terms = acceptedOf(history, TERMS) ?: return null
        val privacy = acceptedOf(history, PRIVACY) ?: return null
        return AcceptedLegalVersions(TERMS, terms, PRIVACY, privacy)
    }

    private fun acceptedOf(
        history: List<ConsentRecordEntity>,
        document: String,
    ): String? {
        val purpose = catalogue.purposes().firstOrNull { it.document?.key == document } ?: return null
        val latest = history.firstOrNull { it.purpose == purpose.key } ?: return null
        return latest.version.takeIf { latest.decision == ConsentDecision.GIVEN.wire }
    }

    private fun overviewOf(userId: UUID): ConsentOverview {
        val history = consents.history(userId)
        val today = clock.instant().atZone(ZONE).toLocalDate()
        val told = notices.noticesOf(userId)
        val purposes =
            catalogue.purposes().map { p ->
                val noticedOn =
                    told
                        .firstOrNull { it.document == p.document?.key && it.version == p.document?.version }
                        ?.notifiedAt
                        ?.atZone(ZONE)
                        ?.toLocalDate()
                ConsentStatus(p, history.firstOrNull { it.purpose == p.key }, today, noticedOn)
            }
        return ConsentOverview(purposes, history)
    }

    private fun record(request: ConsentRequest) =
        ConsentRecordEntity(request.purpose, request.version, request.decision.wire, request.channel.wire, clock.instant())

    private companion object {
        /** The legal documents the verification e-mail names (V15), as keys in docs/legal/versions.yaml. */
        const val TERMS = LegalDocument.TERMS
        const val PRIVACY = "privacy"

        /** The day a legal version applies from is a day in Bulgaria. */
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
