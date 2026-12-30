package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.EntityFacts
import bg.taxfiller.accounting.model.NotVatRegisteredException
import bg.taxfiller.accounting.model.PracticeUnavailableException
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.vat.BranchRef
import bg.taxfiller.accounting.model.vat.Declarant
import bg.taxfiller.accounting.model.vat.EarlierDocument
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.OpenCredit
import bg.taxfiller.accounting.model.vat.Registrant
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.accounting.model.vat.VatEntry
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
import bg.taxfiller.accounting.repository.vat.SnapshotStore
import bg.taxfiller.records.AbsenceCover
import java.math.BigDecimal
import java.time.Clock

/** Everything of one month this service holds, read in one transaction; [stamp] tells later whether the ledgers changed. */
data class MonthInput(
    val period: Stored<VatPeriod>,
    val profile: ProfileData,
    val entries: List<Stored<VatEntry>>,
    val earlier: List<EarlierDocument>,
    val carried: CarriedCredit,
    val stamp: String,
)

/** The credit a month starts with, and from which months it is when that is known. */
data class CarriedCredit(
    val amount: BigDecimal,
    val byMonth: List<OpenCredit> = emptyList(),
)

/** The tables a return is put together from. */
data class ReturnSources(
    val periods: PeriodStore,
    val profiles: ProfileStore,
    val entries: EntryStore,
    val ledgers: LedgerStore,
    val snapshots: SnapshotStore,
)

/**
 * Puts together what tax-engine computes a month from: the `ready` entries in ledger order, the registered person from
 * the profile and practice-service, the credit carried from the month before. It adds up and decides nothing itself.
 */
class ReturnAssembler(
    private val sources: ReturnSources,
    private val profileRows: RecordRowMapper<ProfileData>,
    private val entities: EntityDirectory,
    private val clock: Clock,
) {
    /** Reads the month in the caller's transaction. */
    fun read(period: Stored<VatPeriod>): MonthInput {
        val firm = period.firmId
        val month = period.data.month
        val profile =
            sources.profiles
                .ofEntity(firm, period.entityId)
                ?.let(profileRows::toModel)
                ?.data ?: throw NotVatRegisteredException()
        return MonthInput(
            period,
            profile,
            sources.entries.ofPeriod(firm, period.id, EntryStatus.READY),
            sources.entries.earlier(firm, period.entityId, period.id, month),
            entered(period.data) ?: carriedFrom(period),
            sources.ledgers.stamp(firm, period.id),
        )
    }

    /** The credit a person entered, or null when nobody did. */
    private fun entered(data: VatPeriod): CarriedCredit? {
        val amount = data.carriedCredit ?: return null
        return CarriedCredit(amount, listOfNotNull(data.carriedCreditMonth?.let { OpenCredit(it, amount) }))
    }

    /** What the last close of the month before left open; nothing when this service holds none. */
    private fun carriedFrom(period: Stored<VatPeriod>): CarriedCredit {
        val before = sources.periods.ofMonth(period.firmId, period.entityId, period.data.month.minusMonths(1))
        val outcome =
            before
                ?.let { sources.snapshots.latest(period.firmId, it.id) }
                ?.result
                ?.outcome ?: return CarriedCredit(BigDecimal.ZERO)
        return CarriedCredit(outcome.carriedAfter, outcome.openCredits)
    }

    /**
     * The request for tax-engine. Asks practice-service for the entity's name, so call it outside a transaction.
     * [declarantId] goes into the file only.
     */
    fun request(
        input: MonthInput,
        declarantId: String? = null,
    ): ReturnRequest {
        val entity = entities.find(input.period.entityId) ?: throw PracticeUnavailableException()
        val numbers = mutableMapOf<String, Int>()
        return ReturnRequest(
            month = input.period.data.month,
            today = AbsenceCover.dayOf(clock.instant()),
            registrant = registrant(input, entity, declarantId),
            rows =
                input.entries.map { entry ->
                    val number = numbers.merge(entry.data.fields.ledger.key, 1, Int::plus)!!
                    LedgerRow(number, entry.id.toString(), entry.data.fields)
                },
            carriedCredit = input.carried.amount,
            openCredits = input.carried.byMonth,
            enteredCells = input.period.data.enteredCells,
            alreadyFiled = input.period.data.filedBefore,
            earlierDocuments = input.earlier,
        )
    }

    private fun registrant(
        input: MonthInput,
        entity: EntityFacts,
        declarantId: String?,
    ): Registrant {
        val month = input.period.data.month
        val profile = input.profile
        val registration = profile.registrationIn(month) ?: throw NotVatRegisteredException()
        return Registrant(
            vatNumber = registration.vatNumber,
            identifier = entity.registerId,
            name = entity.name,
            address = registration.address,
            declarant =
                profile.representativeIn(month)?.let {
                    Declarant(it.name, declarantId, it.capacity, it.town, it.postCode, it.address)
                },
            branches = profile.branches.filter { it.during(month) }.map { BranchRef(it.number, it.name) },
            coefficient = profile.coefficientOf(month.year),
            registrationKind = registration.ground,
            registeredFrom = registration.from,
            registeredTo = registration.to,
            cashAccounting = profile.settingsIn(month)?.cashAccounting ?: false,
        )
    }
}
