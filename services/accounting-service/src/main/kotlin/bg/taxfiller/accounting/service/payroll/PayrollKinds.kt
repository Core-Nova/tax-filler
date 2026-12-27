package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.DayRange
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.PersonStatus
import bg.taxfiller.accounting.model.payroll.RecordedStatus
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.repository.payroll.PayrollRecordStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.StateMachine
import java.time.YearMonth
import java.util.UUID

/** The client group and entity a payroll record belongs to. */
data class Home(
    val clientId: UUID,
    val entityId: UUID,
)

/** A record about to be written: [id] is null for a new one. */
data class Draft<T>(
    val firmId: UUID,
    val id: UUID?,
    val entityId: UUID,
    val data: T,
)

/** What differs between the kinds of payroll records; every call runs in the caller's transaction. */
interface PayrollKind<T : Any> {
    val type: String
    val machine: StateMachine<Unit>

    /** [data] as it is stored; 400 naming every field that does not fit. */
    fun checked(data: T): T

    /** Where a new record belongs; 400 when what it refers to is not there. */
    fun home(
        firmId: UUID,
        data: T,
        entityId: UUID?,
    ): Home

    /** The rules that need other records. */
    fun requireFits(draft: Draft<T>)

    /** What [data] says of [month]: a change that says the same of a month does not touch it. Null: nothing. */
    fun about(
        data: T,
        month: YearMonth,
    ): Any?

    /** Whether other records point at [record], so it cannot be deleted. */
    fun inUse(record: Stored<T>): Boolean = false

    /** Removes what is kept for [record] beside it, before it is deleted. */
    fun forget(record: Stored<T>) {}
}

/** People: in the employer whose accounting profile exists; the same number once per employer. */
class PersonKind(
    private val profiles: ProfileStore,
    private val people: PayrollRecordStore,
    private val sealed: SealedRecords<PayrollPerson>,
    private val contracts: PayrollRecordStore,
    private val payments: PayrollRecordStore,
) : PayrollKind<PayrollPerson> {
    override val type = RecordTypes.PAYROLL_PERSON
    override val machine = PersonStatus.MACHINE

    override fun checked(data: PayrollPerson) = PayrollRules.person(data)

    override fun home(
        firmId: UUID,
        data: PayrollPerson,
        entityId: UUID?,
    ): Home {
        val profile = entityId?.let { profiles.ofEntity(firmId, it) }
        if (profile == null || profile.status != ProfileStatus.ACTIVE) throw ValidationFailedException("entityId", "no_profile")
        return Home(profile.clientId, profile.entityId)
    }

    override fun requireFits(draft: Draft<PayrollPerson>) {
        val identifier = draft.data.identifier ?: return
        // one at a time per employer, so two requests cannot add the same person
        profiles.ofEntity(draft.firmId, draft.entityId)?.let { profiles.lock(draft.firmId, it.id) }
        val others = sealed.open(draft.firmId, people.ofEntity(draft.firmId, draft.entityId)).filter { it.id != draft.id }
        if (others.any { it.data.identifier == identifier }) throw DuplicateRecordException()
    }

    /** A person's facts go into the open months only: a closed one keeps the person as they were. */
    override fun about(
        data: PayrollPerson,
        month: YearMonth,
    ): Any? = null

    override fun inUse(record: Stored<PayrollPerson>): Boolean {
        val theirs = PayrollFilter(person = record.id)
        return contracts.counts(record.firmId, theirs) + payments.counts(record.firmId, theirs) > 0
    }
}

/** The person a contract or a payment names. */
class PersonOfRecord(
    private val people: PayrollRecordStore,
) {
    fun home(
        firmId: UUID,
        personId: UUID,
    ): Home {
        val person = people.find(firmId, personId) ?: throw ValidationFailedException(FIELD, "not_found")
        if (person.status != PersonStatus.ACTIVE) throw ValidationFailedException(FIELD, "archived")
        return Home(person.clientId, person.entityId)
    }

    private companion object {
        const val FIELD = "personId"
    }
}

class ContractKind(
    private val contracts: PayrollRecordStore,
    private val rows: RecordRowMapper<EmploymentContract>,
    private val absences: PayrollRecords<PayrollAbsence>,
    private val people: PersonOfRecord,
    private val inputs: RunInputs,
) : PayrollKind<EmploymentContract> {
    override val type = RecordTypes.PAYROLL_CONTRACT
    override val machine = RecordedStatus.machine(type)

    override fun checked(data: EmploymentContract) = PayrollRules.contract(data)

    override fun home(
        firmId: UUID,
        data: EmploymentContract,
        entityId: UUID?,
    ) = people.home(firmId, data.personId)

    override fun requireFits(draft: Draft<EmploymentContract>) {
        val id = draft.id ?: return
        val before = contracts.find(draft.firmId, id)?.let { rows.toModel(it).data } ?: return
        if (before.personId != draft.data.personId) throw ValidationFailedException("personId", "fixed")
        val away = absences.sealed.open(draft.firmId, absences.store.matching(draft.firmId, PayrollFilter(contract = id)))
        if (away.any { it.data.from.isBefore(draft.data.startedOn) }) throw ValidationFailedException("startedOn", "has_absences")
        if (away.any { draft.data.endedOn?.isBefore(it.data.to) == true }) throw ValidationFailedException("endedOn", "has_absences")
    }

    override fun about(
        data: EmploymentContract,
        month: YearMonth,
    ): Any? = data.about(month)

    override fun inUse(record: Stored<EmploymentContract>) = absences.store.counts(record.firmId, PayrollFilter(contract = record.id)) > 0

    override fun forget(record: Stored<EmploymentContract>) = inputs.forgetContract(record.firmId, record.id)
}

/** Absences: inside their contract, and never two at once. */
class AbsenceKind(
    private val absences: PayrollRecordStore,
    private val sealed: SealedRecords<PayrollAbsence>,
    private val contracts: PayrollRecordStore,
    private val contractRows: RecordRowMapper<EmploymentContract>,
) : PayrollKind<PayrollAbsence> {
    override val type = RecordTypes.PAYROLL_ABSENCE
    override val machine = RecordedStatus.machine(type)

    override fun checked(data: PayrollAbsence) = PayrollRules.absence(data)

    override fun home(
        firmId: UUID,
        data: PayrollAbsence,
        entityId: UUID?,
    ): Home {
        val contract = contracts.find(firmId, data.contractId) ?: throw ValidationFailedException("contractId", "not_found")
        return Home(contract.clientId, contract.entityId)
    }

    override fun requireFits(draft: Draft<PayrollAbsence>) {
        val data = draft.data
        // one at a time per contract, so two requests cannot enter the same days
        val row = contracts.lock(draft.firmId, data.contractId) ?: throw ValidationFailedException("contractId", "not_found")
        val contract = contractRows.toModel(row).data
        val inside = !data.from.isBefore(contract.startedOn) && contract.endedOn?.isBefore(data.to) != true
        if (row.entityId != draft.entityId) throw ValidationFailedException("contractId", "not_found")
        if (!inside) throw ValidationFailedException("from", "outside_contract")
        val days = DayRange(data.from, data.to)
        val theirs = absences.matching(draft.firmId, PayrollFilter(contract = data.contractId)).filter { it.id != draft.id }
        if (sealed.open(draft.firmId, theirs).any {
                days.common(DayRange(it.data.from, it.data.to)) != null
            }
        ) {
            throw ValidationFailedException("from", "overlaps")
        }
    }

    override fun about(
        data: PayrollAbsence,
        month: YearMonth,
    ): Any? = data.about(month)
}

class CivilPaymentKind(
    private val payments: PayrollRecordStore,
    private val rows: RecordRowMapper<CivilPayment>,
    private val people: PersonOfRecord,
) : PayrollKind<CivilPayment> {
    override val type = RecordTypes.PAYROLL_CIVIL_PAYMENT
    override val machine = RecordedStatus.machine(type)

    override fun checked(data: CivilPayment) = PayrollRules.civil(data)

    override fun home(
        firmId: UUID,
        data: CivilPayment,
        entityId: UUID?,
    ) = people.home(firmId, data.personId)

    override fun requireFits(draft: Draft<CivilPayment>) {
        val before = draft.id?.let { payments.find(draft.firmId, it) }?.let { rows.toModel(it).data } ?: return
        if (before.personId != draft.data.personId) throw ValidationFailedException("personId", "fixed")
    }

    override fun about(
        data: CivilPayment,
        month: YearMonth,
    ): Any? = data.takeIf { it.month() == month }
}
