package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.MethodDetails
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.SavedMethod
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Saved methods, payment attempts and the direct-debit sweep's finds over JDBC (`payment_method`, `payment_attempt`). */
class JdbcSavedMethodRepository(
    private val jdbc: JdbcClient,
) : SavedMethodStore,
    AttemptStore,
    DebitSweepReader {
    override fun insert(method: SavedMethod) {
        jdbc
            .sql(
                "insert into payment_method (id, firm_id, client_id, kind, status, provider, setup_ref, setup_url, " +
                    "created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                method.id,
                method.firmId,
                method.clientId,
                method.kind,
                method.status,
                method.provider,
                method.setupRef,
                method.setupUrl,
                method.createdBy,
                Timestamp.from(method.createdAt),
            ).update()
    }

    override fun find(
        firmId: UUID,
        id: UUID,
    ): SavedMethod? = one("select * from payment_method where firm_id = ? and id = ?", firmId, id)

    override fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): SavedMethod? = one("select * from payment_method where firm_id = ? and id = ? for update", firmId, id)

    override fun forWebhook(id: UUID): SavedMethod? {
        setting("app.payment_method_id", id.toString())
        return jdbc
            .sql("select * from payment_method where id = ?")
            .param(id)
            .query(::method)
            .optional()
            .orElse(null)
    }

    override fun active(
        firmId: UUID,
        clientId: UUID,
        kind: String,
    ): SavedMethod? =
        one("select * from payment_method where firm_id = ? and client_id = ? and kind = ? and status = 'active'", firmId, clientId, kind)

    override fun activeOf(
        firmId: UUID,
        clientIds: Collection<UUID>,
    ): List<SavedMethod> {
        if (clientIds.isEmpty()) return emptyList()
        return jdbc
            .sql(
                "select * from payment_method where firm_id = :firm and status = 'active' and client_id in (:clients) " +
                    "order by activated_at desc, id desc",
            ).param("firm", firmId)
            .param("clients", clientIds.toList())
            .query(::method)
            .list()
    }

    override fun activate(
        firmId: UUID,
        id: UUID,
        details: MethodDetails,
        at: Instant,
    ) {
        jdbc
            .sql(
                "update payment_method set status = 'active', provider_token = ?, last4 = ?, brand = ?, exp_month = ?, exp_year = ?, " +
                    "mandate_reference = ?, activated_at = ? where firm_id = ? and id = ?",
            ).params(
                details.token,
                details.last4,
                details.brand,
                details.expMonth,
                details.expYear,
                details.mandateReference,
                Timestamp.from(at),
                firmId,
                id,
            ).update()
    }

    override fun remove(
        firmId: UUID,
        id: UUID,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "update payment_method set status = 'removed', provider_token = null, removed_by = ?, removed_at = ? " +
                    "where firm_id = ? and id = ?",
            ).params(by, Timestamp.from(at), firmId, id)
            .update()
    }

    override fun insert(attempt: PaymentAttempt) {
        jdbc
            .sql(
                "insert into payment_attempt (id, firm_id, client_id, invoice_id, method_id, kind, status, amount, currency, " +
                    "idempotency_key, provider, provider_ref, collect_on, notified_on, failure_reason, requested_by, " +
                    "created_at, updated_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                attempt.id,
                attempt.firmId,
                attempt.clientId,
                attempt.invoiceId,
                attempt.methodId,
                attempt.kind,
                attempt.status,
                attempt.amount,
                attempt.currency,
                attempt.idempotencyKey,
                attempt.provider,
                attempt.providerRef,
                attempt.collectOn?.let(Date::valueOf),
                attempt.notifiedOn?.let(Date::valueOf),
                attempt.failureReason,
                attempt.requestedBy,
                Timestamp.from(attempt.createdAt),
                Timestamp.from(attempt.updatedAt),
            ).update()
    }

    override fun byKey(
        firmId: UUID,
        key: UUID,
    ): PaymentAttempt? = oneAttempt("select * from payment_attempt where firm_id = ? and idempotency_key = ?", firmId, key)

    override fun attemptForWebhook(id: UUID): PaymentAttempt? {
        setting("app.payment_attempt_id", id.toString())
        return jdbc
            .sql("select * from payment_attempt where id = ?")
            .param(id)
            .query(::attempt)
            .optional()
            .orElse(null)
    }

    override fun attemptForUpdate(
        firmId: UUID,
        id: UUID,
    ): PaymentAttempt? = oneAttempt("select * from payment_attempt where firm_id = ? and id = ? for update", firmId, id)

    override fun openOf(
        firmId: UUID,
        invoiceId: UUID,
    ): PaymentAttempt? =
        oneAttempt(
            "select * from payment_attempt where firm_id = ? and invoice_id = ? and status in ('scheduled', 'pending', 'requires_action')",
            firmId,
            invoiceId,
        )

    override fun ofInvoice(
        firmId: UUID,
        invoiceId: UUID,
        limit: Int,
    ): List<PaymentAttempt> =
        jdbc
            .sql("select * from payment_attempt where firm_id = ? and invoice_id = ? order by created_at desc, id desc limit ?")
            .params(firmId, invoiceId, limit)
            .query(::attempt)
            .list()

    override fun move(
        firmId: UUID,
        id: UUID,
        change: AttemptChange,
        from: Set<String>,
    ): Boolean =
        jdbc
            .sql(
                "update payment_attempt set status = ?, updated_at = ?, failure_reason = coalesce(?, failure_reason), " +
                    "provider_ref = coalesce(?, provider_ref), amount = coalesce(?, amount), " +
                    "action_url = case when ? = 'requires_action' then coalesce(?, action_url) end " +
                    "where firm_id = ? and id = ? and status = any(?)",
            ).params(
                change.status,
                Timestamp.from(change.at),
                change.reason,
                change.providerRef,
                change.amount,
                change.status,
                change.actionUrl,
                firmId,
                id,
                from.sorted().toTypedArray(),
            ).update() == 1

    override fun collectionsDue(
        firmId: UUID,
        today: LocalDate,
        limit: Int,
    ): List<PaymentAttempt> =
        jdbc
            .sql(
                "select * from payment_attempt where firm_id = ? and status = 'scheduled' and collect_on <= ? " +
                    "order by collect_on, id limit ?",
            ).params(firmId, Date.valueOf(today), limit)
            .query(::attempt)
            .list()

    override fun cancelScheduled(
        firmId: UUID,
        methodId: UUID,
        reason: String,
        at: Instant,
    ): Int =
        jdbc
            .sql(
                "update payment_attempt set status = 'cancelled', failure_reason = ?, updated_at = ? " +
                    "where firm_id = ? and method_id = ? and status = 'scheduled'",
            ).params(reason, Timestamp.from(at), firmId, methodId)
            .update()

    override fun firms(limit: Int): List<UUID> {
        setting("app.debit_sweep", "on")
        return jdbc
            .sql(
                "select firm_id from payment_method where kind = 'direct_debit' and status = 'active' " +
                    "union select firm_id from payment_attempt where status = 'scheduled' order by 1 limit ?",
            ).param(limit)
            .query { rs, _ -> rs.getObject(1, UUID::class.java) }
            .list()
    }

    override fun uncollected(
        firmId: UUID,
        limit: Int,
    ): List<UUID> =
        jdbc
            .sql(
                "select i.id from invoice i join payment_method m on m.firm_id = i.firm_id and m.client_id = i.client_id " +
                    "and m.kind = 'direct_debit' and m.status = 'active' " +
                    "where i.firm_id = ? and i.status in ('issued', 'partial', 'overdue') " +
                    "and i.data ->> 'kind' in ('invoice', 'debit_note') " +
                    "and (i.data ->> 'dueDate') is not null and not exists (select 1 from payment_attempt a " +
                    "where a.firm_id = i.firm_id and a.invoice_id = i.id " +
                    "and ((a.kind = 'collection' and a.status <> 'cancelled') " +
                    "or a.status in ('scheduled', 'pending', 'requires_action'))) " +
                    "order by i.data ->> 'dueDate', i.id limit ?",
            ).params(firmId, limit)
            .query { rs, _ -> rs.getObject(1, UUID::class.java) }
            .list()

    private fun setting(
        name: String,
        value: String,
    ) {
        jdbc
            .sql("select set_config(?, ?, true)")
            .params(name, value)
            .query(String::class.java)
            .single()
    }

    private fun one(
        sql: String,
        vararg params: Any,
    ): SavedMethod? =
        jdbc
            .sql(sql)
            .params(*params)
            .query(::method)
            .optional()
            .orElse(null)

    private fun oneAttempt(
        sql: String,
        vararg params: Any,
    ): PaymentAttempt? =
        jdbc
            .sql(sql)
            .params(*params)
            .query(::attempt)
            .optional()
            .orElse(null)

    private fun method(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): SavedMethod =
        SavedMethod(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            kind = rs.getString("kind"),
            status = rs.getString("status"),
            provider = rs.getString("provider"),
            setupRef = rs.getString("setup_ref"),
            setupUrl = rs.getString("setup_url"),
            providerToken = rs.getString("provider_token"),
            brand = rs.getString("brand"),
            last4 = rs.getString("last4"),
            expMonth = rs.getObject("exp_month") as Int?,
            expYear = rs.getObject("exp_year") as Int?,
            mandateReference = rs.getString("mandate_reference"),
            createdBy = rs.getString("created_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            activatedAt = rs.getTimestamp("activated_at")?.toInstant(),
        )

    private fun attempt(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): PaymentAttempt =
        PaymentAttempt(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            methodId = rs.getObject("method_id", UUID::class.java),
            kind = rs.getString("kind"),
            status = rs.getString("status"),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            provider = rs.getString("provider"),
            requestedBy = rs.getString("requested_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
            idempotencyKey = rs.getObject("idempotency_key", UUID::class.java),
            providerRef = rs.getString("provider_ref"),
            collectOn = rs.getDate("collect_on")?.toLocalDate(),
            notifiedOn = rs.getDate("notified_on")?.toLocalDate(),
            failureReason = rs.getString("failure_reason"),
            actionUrl = rs.getString("action_url"),
        )
}
