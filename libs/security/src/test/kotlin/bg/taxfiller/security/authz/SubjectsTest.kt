package bg.taxfiller.security.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.WorkspaceMembership
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** The adapter from a verified token to the decision subject, and what the decider then makes of it. */
class SubjectsTest {
    private val tokens = TestTokens()
    private val verifier = tokens.verifier()
    private val decider = CataloguePolicyDecider()
    private val now = Instant.parse("2027-03-01T10:00:00Z")
    private val context = DecisionContext(Clock.fixed(now, ZoneOffset.UTC))
    private val clientCase = Resource("case", "c-1", owner = "client-1", taxYear = 2026)

    private fun principal(
        subject: String,
        actor: String? = null,
        roles: Set<Role> = setOf(Role.TAX_USER),
        azp: String? = null,
    ) = Principal(subject, actor, roles, emptySet(), emptySet(), null, null, azp = azp)

    @Test
    fun `an ordinary token is a person without a grant, amr and azp carried over`() {
        val subject = Subjects.of(principal("u-1").copy(amr = setOf("pwd"), azp = "taxfiller-bff"))
        subject shouldBe Subject.Person("u-1", roles = setOf(Role.TAX_USER), amr = setOf("pwd"), azp = "taxfiller-bff")
    }

    @Test
    fun `a delegated token carries its grant from delegation id, scopes, years and grant end`() {
        val end = Instant.parse("2027-04-30T00:00:00Z")
        val token = tokens.delegated("client-1", "acc-1", setOf("case:read"), setOf(2026), grantExpiresAt = end)
        val subject = Subjects.of(verifier.verify(token)).shouldBeInstanceOf<Subject.Person>()
        subject.actor shouldBe "acc-1"
        subject.grant shouldBe Grant("dlg-test", setOf("case:read"), setOf(2026), end)
        subject.hasSecondFactor shouldBe false
    }

    @Test
    fun `a delegated token carries the countries of its grant, Bulgaria when it names none`() {
        val token = tokens.delegatedIn(listOf("bg", "RO"), "client-1", "acc-1")
        val principal = verifier.verify(token)
        principal.countries shouldBe setOf("BG", "RO")
        Subjects
            .of(principal)
            .shouldBeInstanceOf<Subject.Person>()
            .grant
            ?.countries shouldBe setOf("BG", "RO")
        val none = Subjects.of(verifier.verify(tokens.delegated("client-1", "acc-1", setOf("case:read"), setOf(2026))))
        none.shouldBeInstanceOf<Subject.Person>().grant?.countries shouldBe Grant.DEFAULT_COUNTRIES
    }

    @Test
    fun `missing grant end means an open grant, a missing delegation id no grant at all`() {
        val open = Principal("client-1", "acc-1", setOf(Role.TAX_USER), setOf("case:read"), setOf(2026), null, "dlg-1")
        val subject = Subjects.of(open).shouldBeInstanceOf<Subject.Person>()
        subject.grant shouldBe Grant("dlg-1", setOf("case:read"), setOf(2026), null)
        decider.decide(subject, Permission.CASE_READ, clientCase, context) shouldBe
            Decision.Allow(RelationshipKind.DELEGATE, "delegate")
        val noGrant = Subjects.of(open.copy(delegationId = null)).shouldBeInstanceOf<Subject.Person>()
        noGrant.grant shouldBe null
        decider.decide(noGrant, Permission.CASE_READ, clientCase, context) shouldBe Decision.Deny(DenyReason.NOT_FOUND)
    }

    @Test
    fun `an ended grant and a year outside the grant are refused`() {
        val ended = tokens.delegated("client-1", "acc-1", setOf("case:read"), setOf(2026), grantExpiresAt = now.minusSeconds(1))
        decider.decide(Subjects.of(verifier.verify(ended)), Permission.CASE_READ, clientCase, context) shouldBe
            Decision.Deny(DenyReason.GRANT_EXPIRED)
        val otherYear = tokens.delegated("client-1", "acc-1", setOf("case:read"), setOf(2025))
        decider.decide(Subjects.of(verifier.verify(otherYear)), Permission.CASE_READ, clientCase, context) shouldBe
            Decision.Deny(DenyReason.GRANT_YEAR_MISMATCH)
    }

    @Test
    fun `missing amr is no second factor, so staff are refused until they use one`() {
        val platform = Resource(ResourceTypes.PLATFORM, "-", owner = null)
        val withoutAmr = Subjects.of(verifier.verify(tokens.withAmr("s-1", setOf(Role.ADMIN), emptyList())))
        decider.decide(withoutAmr, Permission.ADMIN_USERS_READ, platform, context) shouldBe
            Decision.Deny(DenyReason.SECOND_FACTOR_REQUIRED)
        val withOtp = Subjects.of(verifier.verify(tokens.user("s-1", setOf(Role.ADMIN))))
        decider.decide(withOtp, Permission.ADMIN_USERS_READ, platform, context) shouldBe
            Decision.Allow(RelationshipKind.STAFF, "ADMIN")
    }

    @Test
    fun `staff permissions hold only in tokens of the admin client`() {
        val platform = Resource(ResourceTypes.PLATFORM, "-", owner = null)
        val viaApp = Subjects.of(verifier.verify(tokens.withClient("s-1", setOf(Role.ADMIN), TestTokens.APP_CLIENT)))
        decider.decide(viaApp, Permission.ADMIN_USERS_READ, platform, context) shouldBe
            Decision.Deny(DenyReason.STAFF_CLIENT_REQUIRED)
        val noClient = Subjects.of(verifier.verify(tokens.withClient("s-1", setOf(Role.ADMIN), null)))
        decider.decide(noClient, Permission.ADMIN_USERS_READ, platform, context) shouldBe
            Decision.Deny(DenyReason.STAFF_CLIENT_REQUIRED)
    }

    @Test
    fun `a staff member acting for someone is refused staff permissions`() {
        val p = Principal("s-1", "acc-1", setOf(Role.ADMIN), emptySet(), emptySet(), null, "dlg-1", amr = setOf("otp"))
        decider.decide(Subjects.of(p), Permission.ADMIN_USERS_READ, Resource(ResourceTypes.PLATFORM, "-", null), context) shouldBe
            Decision.Deny(DenyReason.STAFF_ROLE_REQUIRED)
    }

    @Test
    fun `a client token of a catalogue service set is that service, any other client token a person`() {
        val set = ServiceSets.SUBMISSION_SERVICE
        Subjects.of(principal(set.clientId, roles = emptySet(), azp = set.clientId)) shouldBe Subject.Service(set.service)
        Subjects
            .of(principal("taxfiller-bff-service", roles = emptySet(), azp = "taxfiller-bff-service"))
            .shouldBeInstanceOf<Subject.Person>()
        // a person signed in through that client is still a person
        val person = Subjects.of(principal("u-1", azp = set.clientId))
        person.shouldBeInstanceOf<Subject.Person>()
    }

    @Test
    fun `token claims parse amr, azp and the grant end in every form libraries hand over`() {
        TokenClaims.amr(listOf("pwd", "otp")) shouldBe setOf("pwd", "otp")
        TokenClaims.amr(null) shouldBe emptySet()
        TokenClaims.instant(1_800_000_000L) shouldBe Instant.ofEpochSecond(1_800_000_000L)
        TokenClaims.instant(java.util.Date.from(now)) shouldBe now
        TokenClaims.instant(now) shouldBe now
        TokenClaims.instant("soon") shouldBe null
        val p = TokenClaims.principal(mapOf("sub" to "u-1", "azp" to "taxfiller-bff", "amr" to listOf("pwd")))
        p.azp shouldBe "taxfiller-bff"
        p.amr shouldBe setOf("pwd")
        p.grantExpiresAt shouldBe null
    }

    @Test
    fun `a firm member's token carries the active firm and its roles to the subject (AX04)`() {
        val claims = mapOf("sub" to "m-1", "ws" to "f-1", "ws_roles" to listOf("partner", "accountant", " ", 7))
        val person = Subjects.of(TokenClaims.principal(claims)).shouldBeInstanceOf<Subject.Person>()
        person.ws shouldBe "f-1"
        person.wsRoles shouldBe setOf("partner", "accountant")
    }

    @Test
    fun `roles without an active firm, or a blank firm, count for nothing`() {
        TokenClaims.principal(mapOf("sub" to "m-1", "ws_roles" to listOf("partner"))).wsRoles shouldBe emptySet()
        val blank = TokenClaims.principal(mapOf("sub" to "m-1", "ws" to " ", "ws_roles" to listOf("partner")))
        blank.ws shouldBe null
        blank.wsRoles shouldBe emptySet()
    }

    @Test
    fun `the tier is the acting person's, act tier on an exchanged token (AC04)`() {
        val own = TokenClaims.principal(mapOf("sub" to "a-1", "tier" to "accountant"))
        own.tier shouldBe "accountant"
        Subjects.of(own).shouldBeInstanceOf<Subject.Person>().isAccountantTier shouldBe true
        val exchanged =
            TokenClaims.principal(
                mapOf("sub" to "client-1", "tier" to "accountant", "act" to mapOf("sub" to "a-1", "tier" to "personal")),
            )
        exchanged.tier shouldBe "personal"
        Subjects.of(exchanged).shouldBeInstanceOf<Subject.Person>().isAccountantTier shouldBe false
        TokenClaims.principal(mapOf("sub" to "a-1", "tier" to " ")).tier shouldBe null
        Subject.Person("a-1", tier = "ACCOUNTANT").isAccountantTier shouldBe false
    }

    @Test
    fun `an own or custodian ws is kept only when membership confirms the acting person (AC04)`() {
        val ws = "6b0f7a52-3c1d-4e8a-9f20-1d2c3b4a5e6f"
        val members = WorkspaceMembership { id, person -> id.toString() == ws && person == "a-1" }
        val own = principal("a-1").copy(ws = ws)
        Subjects.ofVerified(own, members).shouldBeInstanceOf<Subject.Person>().ws shouldBe ws
        Subjects.ofVerified(principal("a-2").copy(ws = ws), members).shouldBeInstanceOf<Subject.Person>().ws shouldBe null
        val custodian = principal("client-1", actor = "a-1").copy(ws = ws)
        Subjects.ofVerified(custodian, members).shouldBeInstanceOf<Subject.Person>().ws shouldBe ws
        val firm = principal("m-1").copy(ws = "f-1", wsRoles = setOf("partner"))
        Subjects.ofVerified(firm, members).shouldBeInstanceOf<Subject.Person>().ws shouldBe "f-1"
    }

    @Test
    fun `an unverified workspace gives no workspace relationship`() {
        val ws = "6b0f7a52-3c1d-4e8a-9f20-1d2c3b4a5e6f"
        val nobody = WorkspaceMembership { _, _ -> false }
        val subject = Subjects.ofVerified(principal("a-1").copy(ws = ws, tier = "accountant"), nobody)
        val record = Resource("workspace", ws, owner = null, workspace = ws)
        decider.decide(subject, Permission.WORKSPACE_READ, record, context) shouldBe Decision.Deny(DenyReason.NOT_FOUND)
    }
}
