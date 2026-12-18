package bg.taxfiller.identity.unit

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.GranteeKind
import bg.taxfiller.identity.model.MemberStatus
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.identity.service.AccountantVerification
import bg.taxfiller.identity.service.FirmGrantPolicy
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

/** TP04b: who may accept, hold, use and end a grant for a firm; repositories are mocks, every id is random. */
class FirmGrantPolicyTest {
    private val now = Instant.parse("2027-03-01T09:00:00Z")
    private val memberships = mock(MembershipRepository::class.java)
    private val activeFirms = mock(ActiveFirmRepository::class.java)
    private val users = mock(UserRepository::class.java)
    private val tiers = mock(AccountTierRepository::class.java)
    private var verified = true
    private val policy =
        FirmGrantPolicy(
            memberships,
            activeFirms,
            users,
            object : AccountantVerification {
                override fun isVerified(userId: UUID) = verified
            },
            tiers,
        )

    private val user = UUID.randomUUID()
    private val firm = UUID.randomUUID()

    private fun joined(vararg roles: String) = Membership.joining(firm, user, roles.toSet(), now)

    private fun ownGrant() = grant(GranteeKind.ACCOUNTANT, null)

    private fun firmGrant() = grant(GranteeKind.FIRM, firm)

    private fun grant(
        kind: GranteeKind,
        firmId: UUID?,
    ) = DelegationGrant(
        UUID.randomUUID(),
        UUID.randomUUID(),
        user,
        GrantTerms(setOf("case:read"), setOf(2026), setOf("BG"), now.plusSeconds(3600)),
        GrantStatus.ACTIVE,
        now,
        null,
        null,
        kind,
        firmId,
    )

    private fun accountantAccount(tier: AccountTier = AccountTier.ACCOUNTANT) {
        `when`(users.roles(user)).thenReturn(setOf(Role.ACCOUNTANT))
        `when`(tiers.tierOf(user)).thenReturn(tier)
    }

    private fun activeIn(vararg roles: String) {
        `when`(activeFirms.of(user)).thenReturn(firm)
        `when`(memberships.activeOf(user, firm)).thenReturn(joined(*roles))
    }

    private fun refusal(block: () -> Unit): String = shouldThrow<ForbiddenException> { block() }.code

    @Test
    fun `a verified accountant of the accountant tier accepts for themselves`() {
        accountantAccount()
        policy.granteeFor(user, forFirm = false).kind shouldBe GranteeKind.ACCOUNTANT
    }

    @Test
    fun `accepting for oneself names the first missing condition`() {
        verified = false
        refusal { policy.granteeFor(user, false) } shouldBe "accountant_not_verified"
        verified = true
        `when`(users.roles(user)).thenReturn(emptySet())
        refusal { policy.granteeFor(user, false) } shouldBe "permission_missing"
        accountantAccount(AccountTier.PERSONAL)
        refusal { policy.granteeFor(user, false) } shouldBe "tier_required"
    }

    @Test
    fun `a partner or an accountant accepts for the firm, an assistant does not`() {
        activeIn("partner")
        policy.granteeFor(user, forFirm = true).firmId shouldBe firm
        activeIn("accountant")
        policy.granteeFor(user, forFirm = true).kind shouldBe GranteeKind.FIRM
        activeIn("assistant")
        refusal { policy.granteeFor(user, true) } shouldBe "permission_missing"
    }

    @Test
    fun `without an active firm nothing is held and nothing is accepted`() {
        `when`(activeFirms.of(user)).thenReturn(null)
        policy.heldFirm(user) shouldBe null
        refusal { policy.granteeFor(user, true) } shouldBe "permission_missing"
        `when`(activeFirms.of(user)).thenReturn(firm)
        `when`(memberships.activeOf(user, firm)).thenReturn(null)
        policy.heldFirm(user) shouldBe null
    }

    @Test
    fun `an accountant grant is held by its accountant, a firm grant by any member of the firm`() {
        policy.isHolder(ownGrant(), user) shouldBe true
        policy.isHolder(ownGrant(), UUID.randomUUID()) shouldBe false
        `when`(memberships.findByFirmAndUser(firm, user)).thenReturn(joined("assistant"))
        policy.isHolder(firmGrant(), user) shouldBe true
        policy.isHolder(firmGrant().copy(firmId = UUID.randomUUID()), user) shouldBe false
        policy.isHolder(firmGrant().copy(firmId = null), user) shouldBe false
    }

    @Test
    fun `using a firm grant needs an active membership with a working role`() {
        policy.useDenial(firmGrant(), user) shouldBe DenyReason.NOT_FOUND
        `when`(memberships.findByFirmAndUser(firm, user)).thenReturn(joined("assistant").copy(status = MemberStatus.INACTIVE))
        policy.useDenial(firmGrant(), user) shouldBe DenyReason.GRANT_EXPIRED
        `when`(memberships.findByFirmAndUser(firm, user)).thenReturn(joined("assistant"))
        policy.useDenial(firmGrant(), user) shouldBe null
    }

    @Test
    fun `using an accountant grant follows the accountant conditions`() {
        accountantAccount()
        policy.useDenial(ownGrant(), user) shouldBe null
        accountantAccount(AccountTier.PERSONAL)
        policy.useDenial(ownGrant(), user) shouldBe DenyReason.TIER_REQUIRED
    }

    @Test
    fun `only an active partner of the holding firm may end the firm's grants`() {
        policy.isFirmPartner(ownGrant(), user) shouldBe false
        `when`(memberships.activeOf(user, firm)).thenReturn(joined("partner", "accountant"))
        policy.isFirmPartner(firmGrant(), user) shouldBe true
        `when`(memberships.activeOf(user, firm)).thenReturn(joined("accountant"))
        policy.isFirmPartner(firmGrant(), user) shouldBe false
        `when`(memberships.activeOf(user, firm)).thenReturn(null)
        policy.isFirmPartner(firmGrant(), user) shouldBe false
    }
}
