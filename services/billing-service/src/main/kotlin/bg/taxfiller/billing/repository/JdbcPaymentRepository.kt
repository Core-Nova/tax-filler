package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.Checkout
import bg.taxfiller.billing.model.FirmDetails
import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentQuery
import bg.taxfiller.billing.model.SweptInvoice
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Payments, checkouts and provider events over JDBC (`payment`, `checkout_session`, `provider_event`). */
class JdbcPaymentRepository(
    private val jdbc: JdbcClient,
) : PaymentStore,
    CheckoutStore,
    ProviderEvents {
    override fun insert(payment: Payment) {
        jdbc
            .sql(
                "insert into payment (id, firm_id, client_id, invoice_id, amount, currency, paid_on, method, source, reference, " +
                    "recorded_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                payment.id,
                payment.firmId,
                payment.clientId,
                payment.invoiceId,
                payment.amount,
                payment.currency,
                Date.valueOf(payment.paidOn),
                payment.method,
                payment.source,
                payment.reference,
                payment.recordedBy,
                Timestamp.from(payment.createdAt),
            ).update()
    }

    override fun page(
        firmId: UUID,
        query: PaymentQuery,
        offset: Int,
        viewerSub: String,
        seeRestricted: Boolean,
    ): List<Payment> =
        jdbc
            .sql(
                "select * from payment p where p.firm_id = :firm " +
                    "and (cast(:client as uuid) is null or p.client_id = cast(:client as uuid)) " +
                    "and (cast(:invoice as uuid) is null or p.invoice_id = cast(:invoice as uuid)) " +
                    "and (cast(:seeRestricted as boolean) or not exists (select 1 from client_access ca where ca.firm_id = p.firm_id " +
                    "and ca.client_id = p.client_id and ca.restricted and not (cast(:viewer as text) = any(ca.members)))) " +
                    "order by p.created_at desc, p.id desc limit :limit offset :offset",
            ).param("firm", firmId)
            .param("client", query.client)
            .param("invoice", query.invoice)
            .param("seeRestricted", seeRestricted)
            .param("viewer", viewerSub)
            .param("limit", query.limit + 1)
            .param("offset", offset)
            .query(::payment)
            .list()

    override fun insert(checkout: Checkout) {
        jdbc
            .sql(
                "insert into checkout_session (id, firm_id, invoice_id, client_id, provider, provider_ref, amount, currency, " +
                    "checkout_url, status, opened_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                checkout.id,
                checkout.firmId,
                checkout.invoiceId,
                checkout.clientId,
                checkout.provider,
                checkout.providerRef,
                checkout.amount,
                checkout.currency,
                checkout.checkoutUrl,
                checkout.status,
                checkout.openedBy,
                Timestamp.from(checkout.createdAt),
            ).update()
    }

    override fun openFor(
        firmId: UUID,
        invoiceId: UUID,
        amount: BigDecimal,
        since: Instant,
    ): Checkout? =
        jdbc
            .sql(
                "select * from checkout_session where firm_id = ? and invoice_id = ? and status = 'open' and amount = ? " +
                    "and created_at >= ? order by created_at desc limit 1",
            ).params(firmId, invoiceId, amount, Timestamp.from(since))
            .query(::checkout)
            .optional()
            .orElse(null)

    override fun forWebhook(id: UUID): Checkout? {
        jdbc
            .sql("select set_config('app.checkout_id', ?, true)")
            .param(id.toString())
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select * from checkout_session where id = ?")
            .param(id)
            .query(::checkout)
            .optional()
            .orElse(null)
    }

    override fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): Checkout? =
        jdbc
            .sql("select * from checkout_session where firm_id = ? and id = ? for update")
            .params(firmId, id)
            .query(::checkout)
            .optional()
            .orElse(null)

    override fun markPaid(
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("update checkout_session set status = 'paid' where firm_id = ? and id = ?").params(firmId, id).update()
    }

    override fun firstTime(
        firmId: UUID,
        provider: String,
        eventId: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into provider_event (firm_id, provider, event_id, received_at) values (?, ?, ?, ?) on conflict do nothing")
            .params(firmId, provider, eventId, Timestamp.from(at))
            .update() == 1

    private fun payment(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): Payment =
        Payment(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            paidOn = rs.getDate("paid_on").toLocalDate(),
            method = rs.getString("method"),
            source = rs.getString("source"),
            reference = rs.getString("reference"),
            recordedBy = rs.getString("recorded_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )

    private fun checkout(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): Checkout =
        Checkout(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            provider = rs.getString("provider"),
            providerRef = rs.getString("provider_ref"),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            checkoutUrl = rs.getString("checkout_url"),
            status = rs.getString("status"),
            openedBy = rs.getString("opened_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )
}

/** The firm's settings and the overdue sweep's finds over JDBC (`billing_settings`, `invoice`). */
class JdbcSettingsRepository(
    private val jdbc: JdbcClient,
) : SettingsStore,
    OverdueSweepReader {
    override fun find(firmId: UUID): BillingSettings? =
        jdbc
            .sql(
                "select payment_term_days, pause_on_overdue, overdue_days, first_invoice_number, debit_notice_days, " +
                    "issuer_name, issuer_address, issuer_identification_number, issuer_vat_number, vat_registered, no_vat_reason " +
                    "from billing_settings where firm_id = ?",
            ).param(firmId)
            .query { rs, _ ->
                BillingSettings(
                    rs.getInt("payment_term_days"),
                    rs.getBoolean("pause_on_overdue"),
                    rs.getInt("overdue_days"),
                    rs.getLong("first_invoice_number"),
                    debitNoticeDays = rs.getInt("debit_notice_days"),
                    issuer =
                        FirmDetails(
                            rs.getString("issuer_name"),
                            rs.getString("issuer_address"),
                            rs.getString("issuer_identification_number"),
                            rs.getString("issuer_vat_number"),
                        ),
                    vatRegistered = rs.getObject("vat_registered") as Boolean?,
                    noVatReason = rs.getString("no_vat_reason"),
                )
            }.optional()
            .orElse(null)

    override fun save(
        firmId: UUID,
        settings: BillingSettings,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into billing_settings (firm_id, payment_term_days, pause_on_overdue, overdue_days, first_invoice_number, " +
                    "debit_notice_days, issuer_name, issuer_address, issuer_identification_number, issuer_vat_number, vat_registered, " +
                    "no_vat_reason, updated_by, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                    "on conflict (firm_id) do update set " +
                    "payment_term_days = excluded.payment_term_days, pause_on_overdue = excluded.pause_on_overdue, " +
                    "overdue_days = excluded.overdue_days, first_invoice_number = excluded.first_invoice_number, " +
                    "debit_notice_days = excluded.debit_notice_days, issuer_name = excluded.issuer_name, " +
                    "issuer_address = excluded.issuer_address, vat_registered = excluded.vat_registered, " +
                    "issuer_identification_number = excluded.issuer_identification_number, " +
                    "issuer_vat_number = excluded.issuer_vat_number, no_vat_reason = excluded.no_vat_reason, " +
                    "updated_by = excluded.updated_by, updated_at = excluded.updated_at",
            ).params(
                firmId,
                settings.paymentTermDays,
                settings.pauseOnOverdue,
                settings.overdueDays,
                settings.firstInvoiceNumber,
                settings.debitNoticeDays,
                settings.issuer.name,
                settings.issuer.address,
                settings.issuer.identificationNumber,
                settings.issuer.vatNumber,
                settings.vatRegistered,
                settings.noVatReason,
                by,
                Timestamp.from(at),
            ).update()
    }

    override fun overdue(
        today: LocalDate,
        limit: Int,
    ): List<SweptInvoice> {
        jdbc
            .sql("select set_config('app.overdue_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql(
                "select i.firm_id, i.id from invoice i left join billing_settings s on s.firm_id = i.firm_id " +
                    "where i.status in ('issued', 'partial') and i.data ->> 'kind' in ('invoice', 'debit_note') " +
                    "and (i.data ->> 'dueDate') is not null " +
                    "and cast(i.data ->> 'dueDate' as date) + coalesce(s.overdue_days, 0) < cast(:today as date) " +
                    "order by i.data ->> 'dueDate', i.id limit :limit",
            ).param("today", today.toString())
            .param("limit", limit)
            .query { rs, _ -> SweptInvoice(rs.getObject("firm_id", UUID::class.java), rs.getObject("id", UUID::class.java)) }
            .list()
    }
}
