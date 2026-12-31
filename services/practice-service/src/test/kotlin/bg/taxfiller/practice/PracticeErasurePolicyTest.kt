package bg.taxfiller.practice

import bg.taxfiller.practice.repository.ClientEvidence
import bg.taxfiller.practice.repository.ClientEvidenceReader
import bg.taxfiller.practice.service.PracticeErasurePolicy
import bg.taxfiller.records.erasure.ErasureScope
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.Period
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/** V48 (ADR 0007): when the firm is done with a client group, and when it is not. */
class PracticeErasurePolicyTest {
    private var known: ClientEvidence? = null
    private var owed = false
    private val reader =
        object : ClientEvidenceReader {
            override fun of(
                firmId: UUID,
                clientId: UUID,
            ) = known

            override fun hasOpenWithdrawal(
                firmId: UUID,
                clientId: UUID?,
            ) = owed
        }
    private val clock = Clock.fixed(Instant.parse("2027-06-15T09:00:00Z"), ZoneOffset.UTC)
    private val policy = PracticeErasurePolicy(reader, Period.ofYears(5), ZoneId.of("Europe/Sofia"), clock)
    private val ofClient = ErasureScope(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())
    private val ofFirm = ofClient.copy(clientId = null)

    @Test
    fun `an unknown client group and one the firm works for are refused`() {
        policy.reasonsAgainst(ofClient) shouldBe listOf("client_unknown")
        known = ClientEvidence("leaving", null, signed = false)
        policy.reasonsAgainst(ofClient) shouldBe listOf("client_active")
    }

    @Test
    fun `what a former client group signed stays for the period, the last day included`() {
        known = ClientEvidence("former", Instant.parse("2022-06-15T09:00:00Z"), signed = true)
        policy.reasonsAgainst(ofClient) shouldBe listOf("retention_running")
        known = ClientEvidence("former", Instant.parse("2022-06-14T09:00:00Z"), signed = true)
        policy.reasonsAgainst(ofClient) shouldBe emptyList()
        known = ClientEvidence("former", Instant.parse("2027-06-14T09:00:00Z"), signed = false)
        policy.reasonsAgainst(ofClient) shouldBe emptyList()
    }

    @Test
    fun `the firm's own deletion waits for no period, only for money it owes a consumer`() {
        known = ClientEvidence("client", null, signed = true)
        policy.reasonsAgainst(ofFirm) shouldBe emptyList()
        owed = true
        policy.reasonsAgainst(ofFirm) shouldBe listOf("refund_owed")
        policy.reasonsAgainst(ofClient) shouldBe listOf("refund_owed", "client_active")
    }
}
