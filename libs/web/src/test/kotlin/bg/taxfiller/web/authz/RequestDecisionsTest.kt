package bg.taxfiller.web.authz

import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.Grant
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** O02: a delegate's read checked twice in one request (the endpoint, then the service) is one decision record. */
class RequestDecisionsTest {
    private val written = mutableListOf<DecisionRecord>()
    private val guard =
        PermissionGuard(
            CataloguePolicyDecider(),
            Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC),
            audit = DecisionAudit(DecisionRecorder { written += it }, "test-service"),
        )
    private val owner = UUID.randomUUID().toString()
    private val grant = Grant("g-1", setOf("case:read", "documents:read"), setOf(2025), null)
    private val delegate = Subject.Person(owner, actor = UUID.randomUUID().toString(), grant = grant)
    private val case = Resource("case", UUID.randomUUID().toString(), owner = owner, taxYear = 2025)

    private fun inRequest() = RequestContextHolder.setRequestAttributes(ServletRequestAttributes(MockHttpServletRequest()))

    @AfterEach
    fun leaveRequest() = RequestContextHolder.resetRequestAttributes()

    @Test
    fun `the same decision twice in one request is recorded once, another permission or record on its own`() {
        inRequest()
        repeat(2) { guard.decide(delegate, listOf(Permission.CASE_READ), case) }
        guard.decide(delegate, listOf(Permission.DOCUMENT_READ), case)
        guard.decide(delegate, listOf(Permission.CASE_READ), case.copy(id = UUID.randomUUID().toString()))
        written.map { it.permission } shouldContainExactly listOf("case.read", "document.read", "case.read")
        written.forEach { it.owner shouldBe owner }
    }

    @Test
    fun `a new request, or none at all, records again`() {
        inRequest()
        guard.decide(delegate, listOf(Permission.CASE_READ), case)
        inRequest()
        guard.decide(delegate, listOf(Permission.CASE_READ), case)
        RequestContextHolder.resetRequestAttributes()
        repeat(2) { guard.decide(delegate, listOf(Permission.CASE_READ), case) }
        written.size shouldBe 4
    }

    @Test
    fun `a refusal after an allow of the same permission is a decision of its own`() {
        inRequest()
        guard.decide(delegate, listOf(Permission.CASE_READ), case)
        guard.decide(delegate, listOf(Permission.CASE_READ), case.copy(taxYear = 2024))
        written.map { it.result } shouldContainExactly listOf("allow", "deny")
    }
}
