package bg.taxfiller.billing

import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpHeaders
import org.springframework.test.web.servlet.get
import java.util.UUID

/**
 * V49: `GET /v1/users/me/export` gives a person all their paid plan purchases, in person only, with every flag at its
 * registry default (off), and never who among staff settled a refund. Rows are written directly, as earlier sales left them.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, "taxfiller.billing.flags.enabled="])
@ExtendWith(OutputCaptureExtension::class)
class AccountExportTest : BillingTestBase() {
    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    /** A purchase of [who] with an early start, paid, withdrawn from and refunded by hand by [STAFF]. */
    private fun refunded(who: Member): String {
        val id = UUID.randomUUID().toString()
        inFirm(who.sub) {
            jdbc
                .sql(
                    """
                    insert into plan_purchase (id, holder_id, idempotency_key, plan_key, price, term_days, currency, status, concluded_at,
                        withdrawal_ends_at, service_starts_at, early_start_request_version, early_start_requested_at,
                        acknowledgement_version, acknowledged_at, purchased_by, terms_version, payment_status, payment_provider,
                        payment_ref, paid_at, withdrawal_statement_version, withdrawn_at, withdrawn_by, refund_amount, refund_status,
                        refund_paid_at, refund_reference, refund_settled_by)
                    values (?::uuid, ?::uuid, gen_random_uuid(), 'old-plan', 30.00, 300, 'EUR', 'withdrawn', '2026-12-01T10:00:00Z',
                        '2026-12-15T22:00:00Z', '2026-12-01T10:00:00Z', '2026-12', '2026-12-01T10:00:00Z', '2026-12',
                        '2026-12-01T10:00:00Z', ?, '2026-12', 'paid', 'sandbox', 'ref-1', '2026-12-01T10:05:00Z', '2027-01',
                        '2026-12-02T10:00:00Z', ?, 29.90, 'paid', '2026-12-03T10:00:00Z', 'TRF-1', ?)
                    """.trimIndent(),
                ).params(id, who.sub, who.sub, who.sub, STAFF)
                .update()
        }
        return id
    }

    @Test
    fun `a person gets every purchase with its early start, payment, withdrawal and refund, with the flags off`(output: CapturedOutput) {
        val who = person()
        val mine = (1..101).map { refunded(who) }
        val theirs = refunded(person())
        val response = mvc.get("/v1/users/me/export") { header("Authorization", "Bearer ${who.token}") }.andReturn().response
        response.getHeader(HttpHeaders.CACHE_CONTROL) shouldBe "no-store"
        val body = read(response).also { it.status shouldBe 200 }.body!!
        body.fieldNames().asSequence().toList() shouldBe listOf("planPurchases")
        body["planPurchases"].map { it["id"].asText() } shouldContainExactlyInAnyOrder mine
        val purchase = body["planPurchases"][0]
        purchase["earlyStart"]["requestVersion"].asText() shouldBe "2026-12"
        purchase["payment"]["status"].asText() shouldBe "paid"
        purchase["withdrawal"]["refund"]["amount"].asText() shouldBe "29.90"
        purchase["withdrawal"]["refundStatus"].asText() shouldBe "paid"
        body.toString() shouldNotContain STAFF
        body.toString() shouldNotContain theirs
        output.all shouldContain "data exported user=${who.sub} plan purchases=101"
        output.all shouldNotContain "29.90"
        get("plan-purchases", who).status shouldBe 404
    }

    @Test
    fun `nothing bought is an empty list, and only the person in person is answered`() {
        val who = person()
        get("users/me/export", who).body!!["planPurchases"].size() shouldBe 0
        val delegated = Member(who.sub, "", tokens.delegated(who.sub, someone(), setOf("case:read"), setOf(2026)))
        get("users/me/export", delegated).let {
            it.status shouldBe 403
            it.code shouldBe "owner_in_person_required"
        }
        // a member of staff gets their own (empty) export, never somebody else's
        refunded(who)
        val staff = someone()
        get("users/me/export", Member(staff, "", tokens.user(staff, setOf(Role.ADMIN)))).body!!["planPurchases"].size() shouldBe 0
        mvc
            .get("/v1/users/me/export")
            .andReturn()
            .response.status shouldBe 401
    }

    private companion object {
        const val STAFF = "staff-member-4711"
    }
}
