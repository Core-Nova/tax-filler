package bg.taxfiller.identity

import bg.taxfiller.identity.repository.IdentityErasure
import bg.taxfiller.records.erasure.ErasureCoverage
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.get
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/** V48 (ADR 0007): no table without a rule, and no route while the flag is off. */
class FirmErasureCoverageTest : FirmTestBase() {
    @Autowired lateinit var transactions: PlatformTransactionManager

    @Test
    fun `every table has a rule for the deletion of a firm, and the firm's own refuse rows of a deleted one`() {
        ErasureCoverage(jdbc, TransactionTemplate(transactions), IdentityErasure.PLAN).problems() shouldBe emptyList()
    }

    @Test
    fun `with the flag off the routes do not exist`() {
        val owner = accountWithSecondFactor(bg.taxfiller.security.Role.ACCOUNTANT)
        val firm = createFirm(owner)
        mvc.get("/v1/firms/current/erasure-requests") { with(member(owner.id, firm, "partner")) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
    }
}
