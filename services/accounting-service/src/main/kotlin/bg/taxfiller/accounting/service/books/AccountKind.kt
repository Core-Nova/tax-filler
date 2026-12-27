package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.AccountHasBalanceException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.AccountFilter
import bg.taxfiller.accounting.model.books.AccountStatus
import bg.taxfiller.accounting.model.books.AccountType
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.repository.books.AccountStore
import bg.taxfiller.accounting.repository.books.Condition
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.MoveCommand

/** The accounts of a company's chart: a number once per company, and no change that would give posted lines another meaning. */
class AccountKind(
    private val accounts: AccountStore,
    private val rows: RecordRowMapper<BookAccount>,
) : BookKind<BookAccount> {
    override val type = RecordTypes.BOOK_ACCOUNT
    override val machine = AccountStatus.MACHINE

    override fun checked(data: BookAccount): BookAccount {
        val account =
            data.copy(
                code = data.code.trim(),
                name = data.name.trim(),
                nameEn = data.nameEn?.trim()?.ifEmpty { null },
                parentCode = data.parentCode?.trim()?.ifEmpty { null },
            )
        val errors = FieldErrors()
        errors.require(BookRules.CODE.matches(account.code), "code", "invalid")
        errors.require(account.name.isNotEmpty(), "name", "required")
        errors.require(account.name.length <= NAME_MAX, "name", "too_long")
        errors.require((account.nameEn?.length ?: 0) <= NAME_MAX, "nameEn", "too_long")
        errors.require(account.currency == null || BookRules.CURRENCY.matches(account.currency), "currency", "invalid")
        errors.require(account.parentCode != account.code, "parentCode", "invalid")
        errors.require(account.origin == BookAccount.LIST || account.origin == BookAccount.OWN, "origin", "invalid")
        val balanceSheet = account.type == AccountType.ASSET || account.type == AccountType.LIABILITY
        val openItems = account.role?.keepsOpenItems == true
        errors.require(!openItems || balanceSheet, "role", "invalid")
        errors.throwIfAny()
        return account
    }

    override fun requireFits(
        home: BookHome,
        before: Stored<BookAccount>?,
        data: BookAccount,
    ) {
        val origin = before?.data?.origin ?: BookAccount.OWN
        if (data.origin != origin) throw ValidationFailedException("origin", "invalid")
        if (before != null) requireSameMeaning(before, data)
        val parentCode = data.parentCode ?: return
        val parent = accounts.ofCode(home.firmId, home.entityId, parentCode)?.let(rows::toModel)
        if (parent == null) throw ValidationFailedException("parentCode", "not_found")
        if (parent.data.type != data.type) throw ValidationFailedException("type", "differs_from_parent")
    }

    private fun requireSameMeaning(
        before: Stored<BookAccount>,
        data: BookAccount,
    ) {
        val old = before.data
        val changed =
            listOf(
                "code" to (old.code != data.code),
                "type" to (old.type != data.type),
                "role" to (old.role != data.role),
                "currency" to (old.currency != data.currency),
            ).filter { it.second }
        if (changed.isNotEmpty() && used(before)) throw ValidationFailedException(changed.first().first, "in_use")
    }

    override fun moved(
        record: Stored<BookAccount>,
        command: MoveCommand,
    ): BookAccount {
        val empty = accounts.balance(record.firmId, record.id).signum() == 0
        if (command.to == AccountStatus.CLOSED && !empty) throw AccountHasBalanceException()
        return record.data
    }

    override fun keptBy(record: Stored<BookAccount>): String? = "in_use".takeIf { used(record) }

    private fun used(record: Stored<BookAccount>) = accounts.used(rows.toRow(record), record.data.code)

    private companion object {
        const val NAME_MAX = 200
    }
}

/** The extra conditions of the list of accounts. */
object AccountConditions {
    fun of(filter: AccountFilter): List<Condition> =
        listOf(
            Condition("t.data ->> 'type' = :type", "type", filter.type),
            Condition("t.data ->> 'role' = :role", "role", filter.role),
            Condition(
                "(starts_with(t.code, :text) or position(lower(:text) in lower(t.data ->> 'name')) > 0)",
                "text",
                filter.text?.trim()?.ifEmpty { null },
            ),
        )
}
