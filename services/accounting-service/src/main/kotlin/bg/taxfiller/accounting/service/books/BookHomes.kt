package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.common.CurrencyCalendar
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** Finds the company a request is about and decides whether the caller may work on it; in the caller's transaction. */
class BookHomes(
    private val profiles: ProfileStore,
    private val rows: RecordRowMapper<ProfileData>,
    private val support: RecordSupport,
    private val currencies: CurrencyCalendar,
) {
    /** A company with an active accounting profile (400 `no_profile`) the caller may write for. */
    fun forWriting(
        caller: Caller,
        entityId: UUID,
    ): BookHome = home(caller, entityId, AccountingPermissions.WRITE) { it == ProfileStatus.ACTIVE }

    /** A company the caller may read; its profile may be archived. */
    fun forReading(
        caller: Caller,
        entityId: UUID,
    ): BookHome = home(caller, entityId, AccountingPermissions.READ) { true }

    private fun home(
        caller: Caller,
        entityId: UUID,
        permission: String,
        fits: (String) -> Boolean,
    ): BookHome {
        val profile =
            profiles.ofEntity(caller.firmId, entityId)?.takeIf { fits(it.status) }
                ?: throw ValidationFailedException("entityId", "no_profile")
        support.requireOnClient(caller, permission, profile.clientId)
        return BookHome(caller.firmId, profile.clientId, entityId)
    }

    /** The coefficient of partial VAT credit the profile of [home] holds for [year], or null when nobody entered one. */
    fun coefficientOf(
        home: BookHome,
        year: Int,
    ): BigDecimal? = profiles.ofEntity(home.firmId, home.entityId)?.let { rows.toModel(it).data.coefficientOf(year) }

    /** The currency the books of [year] are kept in; 400 on [field] for a year the calendar does not know. */
    fun currencyOf(
        year: Int,
        field: String,
    ): String = currencies.currencyOf(year) ?: throw ValidationFailedException(field, "invalid")

    fun currencyOf(
        day: LocalDate,
        field: String,
    ): String = currencyOf(day.year, field)
}
