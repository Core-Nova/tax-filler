package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.LegalAcceptanceEntity
import bg.taxfiller.identity.model.AcceptanceParty
import bg.taxfiller.identity.model.AcceptanceStatus
import bg.taxfiller.identity.model.AcceptedDocument
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.identity.repository.LegalAcceptanceRepository
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * V46 (review L1-15): the accountant terms and the data processing addendum, accepted by a firm (through a partner) or, the
 * terms only, by an individual accountant; recorded with person, version and time. Only the version in force can be
 * accepted (409 `outdated_version`); a required document left out is 400 `terms_not_accepted`, one that does not concern
 * the party 400 `unknown_document`; each names the `documents` it means. Accepting a version again adds no row. Nothing here
 * locks a firm or an accountant out: the reads say what is missing. Logs carry ids, document keys and versions.
 */
@Service
class LegalAcceptanceService(
    private val acceptances: LegalAcceptanceRepository,
    private val notices: LegalChangeNoticeRepository,
    private val legal: LegalCatalogue,
    private val memberships: MembershipRepository,
    private val profiles: AccountantProfileRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(LegalAcceptanceService::class.java)

    /** Refuses unless [accepted] names every document [party] needs, each at the version in force. Writes nothing. */
    fun requireAll(
        party: AcceptanceParty,
        accepted: List<AcceptedDocument>,
    ) {
        requireKnown(party, accepted)
        val missing = party.documents - accepted.map { it.document }.toSet()
        if (missing.isNotEmpty()) throw refusal(HttpStatus.BAD_REQUEST, "terms_not_accepted", "The documents must be accepted", missing)
        requireInForce(accepted)
    }

    /** Records what the creator of [firmId] accepted on its behalf, in the transaction that creates it (after [requireAll]). */
    @Transactional
    fun recordForNewFirm(
        firmId: UUID,
        userId: UUID,
        accepted: List<AcceptedDocument>,
    ) = append(firmId, userId, accepted, emptyList())

    /**
     * An accountant profile is being submitted: the first time the accountant terms must be accepted with it. A request sent
     * again needs no new acceptance while the one on record still counts.
     */
    @Transactional
    fun acceptWithProfile(
        userId: UUID,
        accepted: List<AcceptedDocument>,
    ) {
        val newest = acceptances.newestOfPerson(userId)
        val onRecord = accepted.isEmpty() && statuses(AcceptanceParty.ACCOUNTANT, newest) { null }.none { it.requiresAcceptance }
        if (onRecord) return
        requireAll(AcceptanceParty.ACCOUNTANT, accepted)
        append(null, userId, accepted, newest)
    }

    /** Where the caller's active firm stands with each document. */
    @Transactional(readOnly = true)
    fun ofFirm(firmId: UUID): List<AcceptanceStatus> =
        statuses(AcceptanceParty.FIRM, acceptances.newestOfFirm(firmId)) { notices.firmToldAt(firmId, it.key, it.version) }

    /**
     * A partner accepts for the firm. The role is read from the membership, not only from the token: someone who stopped being
     * a partner while their token is still valid can no longer bind the firm (403 `partner_only`).
     */
    @Transactional
    fun acceptForFirm(
        caller: FirmCaller,
        accepted: List<AcceptedDocument>,
    ): List<AcceptanceStatus> {
        val roles = memberships.activeOf(caller.userId, caller.firmId)?.roles.orEmpty()
        if (!FirmRoleRules.holds(roles, Permission.FIRM_MANAGE)) throw ForbiddenException(DenyReason.PARTNER_ONLY.code)
        requireKnown(AcceptanceParty.FIRM, accepted)
        requireInForce(accepted)
        append(caller.firmId, caller.userId, accepted, acceptances.newestOfFirm(caller.firmId))
        return ofFirm(caller.firmId)
    }

    /** Where the person stands as an individual accountant; 404 `accountant_profile_not_found` without a profile. */
    @Transactional(readOnly = true)
    fun ofAccountant(userId: UUID): List<AcceptanceStatus> {
        requireProfile(userId)
        val told = notices.noticesOf(userId)
        return statuses(AcceptanceParty.ACCOUNTANT, acceptances.newestOfPerson(userId)) { document ->
            told.firstOrNull { it.document == document.key && it.version == document.version }?.notifiedAt
        }
    }

    /** The person accepts for themselves, for example a new version or a profile older than this rule. */
    @Transactional
    fun acceptAsAccountant(
        userId: UUID,
        accepted: List<AcceptedDocument>,
    ): List<AcceptanceStatus> {
        requireProfile(userId)
        requireAll(AcceptanceParty.ACCOUNTANT, accepted)
        append(null, userId, accepted, acceptances.newestOfPerson(userId))
        return ofAccountant(userId)
    }

    private fun requireProfile(userId: UUID) {
        profiles.find(userId) ?: throw NotFoundException(AccountantProfileService.PROFILE_NOT_FOUND)
    }

    private fun requireKnown(
        party: AcceptanceParty,
        accepted: List<AcceptedDocument>,
    ) {
        val unknown = accepted.map { it.document } - party.documents.toSet()
        // the unknown keys are the caller's own text: they are not repeated in the answer
        if (unknown.isNotEmpty()) {
            throw refusal(HttpStatus.BAD_REQUEST, "unknown_document", "Not a document to accept here", party.documents)
        }
    }

    private fun requireInForce(accepted: List<AcceptedDocument>) {
        val outdated = accepted.filter { document(it.document).version != it.version }.map { it.document }.distinct()
        if (outdated.isNotEmpty()) {
            throw refusal(HttpStatus.CONFLICT, "outdated_version", "This is not the version in force", outdated)
        }
    }

    private fun append(
        firmId: UUID?,
        userId: UUID,
        accepted: List<AcceptedDocument>,
        newest: List<LegalAcceptanceEntity>,
    ) {
        val at = clock.instant()
        accepted
            .distinct()
            .filter { a -> newest.none { it.document == a.document && it.version == a.version } }
            .forEach {
                acceptances.append(LegalAcceptanceEntity(firmId, userId, it.document, it.version, at))
                log.info("legal document accepted user={} firm={} document={} version={}", userId, firmId, it.document, it.version)
            }
    }

    private fun statuses(
        party: AcceptanceParty,
        newest: List<LegalAcceptanceEntity>,
        toldAt: (LegalDocument) -> Instant?,
    ): List<AcceptanceStatus> {
        val today = clock.instant().atZone(ZONE).toLocalDate()
        return party.documents.map { key ->
            val document = document(key)
            AcceptanceStatus(
                document,
                newest.firstOrNull { it.document == key },
                today,
                toldAt(document)?.atZone(ZONE)?.toLocalDate(),
            )
        }
    }

    private fun document(key: String): LegalDocument =
        legal.document(key) ?: error("legal document $key is not in docs/legal/versions.yaml")

    private fun refusal(
        status: HttpStatus,
        code: String,
        title: String,
        documents: List<String>,
    ) = ProblemException(status, code, title, extensions = mapOf("documents" to documents))

    private companion object {
        /** The day a legal version applies from is a day in Bulgaria. */
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
