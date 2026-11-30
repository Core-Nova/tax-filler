package bg.taxfiller.security.authz

import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.orNull
import io.kotest.property.arbitrary.subsequence
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** Invariants of [CataloguePolicyDecider] over random subjects, resources and times (seeded, so a failure repeats). */
class PolicyPropertiesTest {
    private val decider: PolicyDecider = CataloguePolicyDecider()

    @OptIn(ExperimentalKotest::class)
    private val config = PropTestConfig(seed = 20261127L)

    @Test
    fun `an actor never gets an in-person permission`() =
        runBlocking<Unit> {
            checkAll(config, delegatedPeople, resources, contexts, Arb.element(inPerson)) { subject, resource, ctx, perm ->
                decider.decide(subject, perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
            }
        }

    @Test
    fun `no relationship never yields allow`() =
        runBlocking<Unit> {
            checkAll(config, unrelatedPeople, resources, contexts, permissions) { subject, resource, ctx, perm ->
                if (resource.owner != subject.sub) {
                    decider.decide(subject, perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
                }
            }
            checkAll(config, resources, contexts, permissions) { resource, ctx, perm ->
                decider.decide(Subject.Service("billing-service"), perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
            }
        }

    @Test
    fun `a revoked or expired grant always denies`() =
        runBlocking<Unit> {
            checkAll(config, delegatedPeople, resources, contexts, permissions) { subject, resource, ctx, perm ->
                val grant = subject.grant ?: return@checkAll
                val expired = grant.expiresAt != null && !ctx.now.isBefore(grant.expiresAt)
                if (expired || grant.id in ctx.revokedGrantIds) {
                    decider.decide(subject, perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
                }
            }
        }

    @Test
    fun `allow on a delegate implies the grant covers the permission and the year`() =
        runBlocking<Unit> {
            checkAll(config, delegatedPeople, resources, contexts, permissions) { subject, resource, ctx, perm ->
                val decision = decider.decide(subject, perm, resource, ctx)
                if (decision is Decision.Allow) {
                    decision.relationship shouldBe RelationshipKind.DELEGATE
                    val grant = requireNotNull(subject.grant)
                    val mapped = grant.scopes.mapNotNull { Relationships.DELEGATE_SCOPES[it] }
                    val ownGrant = (perm == Permission.GRANT_REVOKE || perm == Permission.GRANT_USE) && resource.id == grant.id
                    (perm in mapped || ownGrant) shouldBe true
                    (resource.taxYear == null || resource.taxYear in grant.taxYears) shouldBe true
                }
            }
        }

    @Test
    fun `staff without a second factor never gets a staff permission`() =
        runBlocking<Unit> {
            checkAll(config, staffWithoutFactor, resources, contexts, permissions) { subject, resource, ctx, perm ->
                if (perm.audience == Audience.STAFF) {
                    decider.decide(subject, perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
                }
            }
        }

    @Test
    fun `nothing writes a locked case`() =
        runBlocking<Unit> {
            checkAll(config, anyPeople, lockedResources, contexts, writes) { subject, resource, ctx, perm ->
                decider.decide(subject, perm, resource, ctx).shouldBeInstanceOf<Decision.Deny>()
            }
        }

    private companion object {
        val BASE: Instant = Instant.parse("2026-03-01T12:00:00Z")
        val PEOPLE = listOf("p-1", "p-2")
        val GRANT_IDS = listOf("g-1", "g-2", "g-3")
        val YEARS = listOf(2023, 2024, 2025, 2026)
        val SCOPES = Relationships.DELEGATE_SCOPES.keys.toList() + "flags:read"
        val inPerson = Permission.entries.filter { it.inPerson }
        val permissions = Arb.enum<Permission>()
        val userRoles = CatalogueRole.entries.filter { it.kind == RoleKind.USER }

        val instants = Arb.long(-90L..90L).map { BASE.plusSeconds(it * 86_400L) }

        val grants =
            arbitrary {
                Grant(
                    id = Arb.element(GRANT_IDS).bind(),
                    scopes = Arb.subsequence(SCOPES).bind().toSet(),
                    taxYears = Arb.subsequence(YEARS).bind().toSet(),
                    expiresAt = instants.orNull(0.2).bind(),
                )
            }

        val anyPeople =
            arbitrary {
                Subject.Person(
                    sub = Arb.element(PEOPLE).bind(),
                    actor = Arb.element("a-1").orNull(0.5).bind(),
                    roles = Arb.subsequence(CatalogueRole.entries).bind().toSet(),
                    grant = grants.orNull(0.3).bind(),
                    amr = Arb.subsequence(listOf("pwd", "otp", "mfa")).bind().toSet(),
                    breakGlassTicket = Arb.element("t-1").orNull(0.5).bind(),
                )
            }

        val delegatedPeople =
            arbitrary { anyPeople.bind().copy(actor = "a-1", grant = grants.bind()) }

        val unrelatedPeople =
            arbitrary { anyPeople.bind().let { it.copy(roles = it.roles.filter { r -> r in userRoles }.toSet()) } }

        val staffWithoutFactor =
            arbitrary {
                anyPeople.bind().copy(actor = null, roles = setOf(Arb.element(CatalogueRole.entries).bind()), amr = setOf("pwd"))
            }

        val resources =
            arbitrary {
                Resource(
                    type = "case",
                    id = Arb.element(GRANT_IDS + "case-1").bind(),
                    owner = Arb.element(PEOPLE).orNull(0.2).bind(),
                    taxYear = Arb.element(YEARS).orNull(0.2).bind(),
                    locked = Arb.boolean().bind(),
                )
            }

        val lockedResources = arbitrary { resources.bind().copy(locked = true) }

        val writes = Arb.element(CataloguePolicyDecider.WRITE_PERMISSIONS.toList())

        val contexts =
            arbitrary {
                DecisionContext(
                    clock = Clock.fixed(instants.bind(), ZoneOffset.UTC),
                    revokedGrantIds = Arb.subsequence(GRANT_IDS).bind().toSet(),
                )
            }
    }
}
