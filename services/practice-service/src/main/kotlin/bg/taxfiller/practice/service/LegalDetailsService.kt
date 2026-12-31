package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordChangedException
import bg.taxfiller.web.NotFoundException
import java.time.Clock

/**
 * The firm's legal details (V45): members read them with `firm.read` and set them with `firm.manage`, with `If-Match`
 * once they exist. They may be saved incomplete; the steps that name the firm in law refuse until they are complete. The
 * routes answer while one of the features that need them is on for the firm (`portal.journey`, `firm.proposals`,
 * `portal.public_page`), else 404.
 */
class LegalDetailsService(
    private val store: LegalDetailsStore,
    private val transactions: FirmTransactions,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun read(caller: Caller): FirmLegalDetails {
        requireOn(caller)
        return transactions.inFirm(caller.firmId) { store.find(caller.firmId) }
    }

    fun update(
        caller: Caller,
        change: FirmLegalDetails,
        ifMatch: String?,
    ): FirmLegalDetails {
        requireOn(caller)
        if (change.vatNumber != null && change.vatRegistered != true) throw ValidationFailedException("vatNumber", "not_allowed")
        return transactions.inFirm(caller.firmId) {
            val current = store.find(caller.firmId)
            if (current.version > 0) IfMatch.require(ifMatch, current.version)
            store.save(caller.firmId, change, current.version, clock.instant(), caller.actorId)
                ?: throw RecordChangedException(store.find(caller.firmId).version)
        }
    }

    private fun requireOn(caller: Caller) {
        val firm = caller.firmId.toString()
        if (USERS.none { flags.enabled(it, firm, caller.principal.wsRoles) }) throw NotFoundException()
    }

    private companion object {
        val USERS = listOf(FeatureFlags.JOURNEY, FeatureFlags.PROPOSALS, FeatureFlags.PUBLIC_PAGE)
    }
}
