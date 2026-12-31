package bg.taxfiller.accounting.profile

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.accounting.service.profile.AccountingErasurePolicy
import bg.taxfiller.accounting.service.profile.Retention
import bg.taxfiller.records.erasure.ErasureScope
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** V48 (ADR 0007): the books of a client group stay for their period while the firm is a customer. */
class AccountingErasurePolicyTest : AccountingTestBase() {
    @Autowired lateinit var statuses: ClientStatusStore

    @Autowired lateinit var retention: Retention

    @Autowired lateinit var erasure: bg.taxfiller.accounting.repository.ErasureStore

    private val firm = UUID.randomUUID()
    private val client = UUID.randomUUID()
    private val scope = ErasureScope(UUID.randomUUID(), firm, client)

    private fun reasons(scope: ErasureScope) = inFirm(firm.toString()) { AccountingErasurePolicy(erasure, retention).reasonsAgainst(scope) }

    private fun month(period: String) =
        inFirm(firm.toString()) {
            jdbc
                .sql(
                    "insert into vat_period (id, firm_id, client_id, entity_id, period, version, status, data, created_at, updated_at) " +
                        "values (gen_random_uuid(), ?, ?, gen_random_uuid(), ?, 1, 'open', '{}', now(), now())",
                ).params(firm, client, period)
                .update()
        }

    @Test
    fun `without books nothing stands against it, with them the client group has to be a former one and the years over`() {
        reasons(scope) shouldBe emptyList()
        month("2001-05")
        reasons(scope) shouldBe listOf("client_active")
        inFirm(firm.toString()) { statuses.record(firm, client, "former", Instant.parse("2002-01-10T10:00:00Z")) }
        reasons(scope) shouldBe emptyList()
        month("2025-11")
        reasons(scope) shouldBe listOf("retention_running")
        reasons(scope.copy(clientId = null)) shouldBe emptyList()
    }
}
