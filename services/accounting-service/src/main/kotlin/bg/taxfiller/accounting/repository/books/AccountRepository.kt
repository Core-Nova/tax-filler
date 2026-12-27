package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.entity.EntityRecordRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.util.UUID

/** The charts of accounts of client companies. */
interface AccountStore : BookRecordStore {
    fun ofCode(
        firmId: UUID,
        entityId: UUID,
        code: String,
    ): EntityRecordRow?

    /** Whether a journal line, a bank movement or an analytic account names the account [id] with number [code]. */
    fun used(
        account: EntityRecordRow,
        code: String,
    ): Boolean

    /** Debit less credit of the posted lines of the account. */
    fun balance(
        firmId: UUID,
        id: UUID,
    ): BigDecimal
}

class JdbcAccountRepository(
    jdbc: JdbcClient,
) : JdbcBookRecordRepository(jdbc, "book_account", "t.code, t.id"),
    AccountStore {
    override fun ofCode(
        firmId: UUID,
        entityId: UUID,
        code: String,
    ): EntityRecordRow? = one("firm_id = ? and entity_id = ? and code = ?", firmId, entityId, code)

    override fun used(
        account: EntityRecordRow,
        code: String,
    ): Boolean =
        jdbc
            .sql(
                "select exists (select 1 from journal_line where firm_id = :firm and account_id = :id) " +
                    "or exists (select 1 from bank_movement where firm_id = :firm and account_id = :id) " +
                    "or exists (select 1 from fixed_asset where firm_id = :firm and entity_id = :entity and :id in " +
                    "((data ->> 'assetAccountId')::uuid, (data ->> 'depreciationAccountId')::uuid, (data ->> 'expenseAccountId')::uuid)) " +
                    "or exists (select 1 from book_account where firm_id = :firm and entity_id = :entity and data ->> 'parentCode' = :code)",
            ).param("firm", account.firmId)
            .param("id", account.id)
            .param("entity", account.entityId)
            .param("code", code)
            .query(Boolean::class.java)
            .single()

    override fun balance(
        firmId: UUID,
        id: UUID,
    ): BigDecimal =
        jdbc
            .sql(
                "select coalesce(sum(l.debit - l.credit), 0) from journal_line l join journal_entry e on e.id = l.entry_id " +
                    "where l.firm_id = ? and l.account_id = ? and e.status = 'posted'",
            ).params(firmId, id)
            .query(BigDecimal::class.java)
            .single()
}
