package bg.taxfiller.billing

import bg.taxfiller.billing.service.SlotFactsAccess
import bg.taxfiller.security.Principal
import bg.taxfiller.security.WorkspaceMembership
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.RequestTrace
import bg.taxfiller.web.AuditUnavailableException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.web.authz.RequestTraceSource
import io.kotest.assertions.throwables.shouldThrow
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

/** The custodian's read of the slot facts fails closed: a decision record that cannot be written refuses the request. */
class SlotFactsAccessTest {
    private val nobody = WorkspaceMembership { _, _ -> false }

    @Test
    fun `a lost decision record of a custodian refuses the read`() {
        val guard =
            PermissionGuard(
                CataloguePolicyDecider(),
                Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC),
                audit = DecisionAudit(DecisionRecorder.UNAVAILABLE, "billing-service"),
                trace = RequestTraceSource { RequestTrace.NONE },
            )
        val workspace = UUID.randomUUID()
        val taxpayer = UUID.randomUUID()
        val custodian =
            Principal(
                subject = taxpayer.toString(),
                actor = UUID.randomUUID().toString(),
                roles = emptySet(),
                scopes = setOf("case:read"),
                taxYears = emptySet(),
                sessionId = null,
                delegationId = null,
                ws = workspace.toString(),
                tier = "accountant",
            )
        shouldThrow<AuditUnavailableException> { SlotFactsAccess(guard, nobody).require(custodian, workspace, taxpayer) }
    }
}
