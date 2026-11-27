package bg.taxfiller.security.authz

import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/**
 * The generated catalogue must agree with the hand-written types it will replace (PV03), so the switch
 * changes no behaviour.
 */
class CatalogueTest {
    @Test
    fun `catalogue roles equal the Role enum`() {
        CatalogueRole.entries.map { it.name }.toSet() shouldBe Role.entries.map { it.name }.toSet()
        AllowedRoles.NAMES shouldBe Role.entries.map { it.name }.toSet()
    }

    @Test
    fun `every role has a bundle`() {
        RoleBundles.BY_ROLE.keys shouldBe CatalogueRole.entries.toSet()
    }

    @Test
    fun `delegate scopes are exactly the delegable scopes`() {
        Relationships.DELEGATE_SCOPES.keys shouldBe Scopes.ALL_DELEGABLE
    }

    @Test
    fun `the owner holds every user permission`() {
        Relationships.OWNER.permissions shouldBe Permission.entries.filter { it.audience == Audience.USER }.toSet()
    }

    @Test
    fun `permissions are found by key`() {
        Permission.entries.forEach { Permission.fromKey(it.key) shouldBe it }
        Permission.fromKey("no.such") shouldBe null
    }
}
