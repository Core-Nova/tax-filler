package bg.taxfiller.security.authz

import bg.taxfiller.security.Role
import bg.taxfiller.security.Roles
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The generated catalogue is the one source of roles (PV03); these pin what services rely on. */
class CatalogueTest {
    @Test
    fun `Role is the catalogue role`() {
        Role.ADMIN shouldBe CatalogueRole.ADMIN
        Role.entries shouldBe CatalogueRole.entries
    }

    @Test
    fun `the database role names are the catalogue roles`() {
        AllowedRoles.NAMES shouldBe CatalogueRole.entries.map { it.name }.toSet()
    }

    @Test
    fun `staff roles are support, admin and analyst`() {
        Roles.STAFF shouldBe setOf(Role.SUPPORT, Role.ADMIN, Role.ANALYST)
        Roles.hasStaffRole(setOf(Role.TAX_USER, Role.ACCOUNTANT)) shouldBe false
        Roles.hasStaffRole(setOf(Role.TAX_USER, Role.ANALYST)) shouldBe true
    }

    @Test
    fun `roles are found by exact name`() {
        Role.entries.forEach { Roles.fromName(it.name) shouldBe it }
        Roles.fromName("admin") shouldBe null
        Roles.fromName("ROOT") shouldBe null
    }

    @Test
    fun `every role has a bundle`() {
        RoleBundles.BY_ROLE.keys shouldBe CatalogueRole.entries.toSet()
    }

    @Test
    fun `delegate scopes are the delegable scopes and the planned case create scope`() {
        Relationships.DELEGATE_SCOPES.keys shouldBe Scopes.ALL_DELEGABLE + Scopes.CASE_CREATE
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
