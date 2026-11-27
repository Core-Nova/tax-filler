package bg.taxfiller.identity

import bg.taxfiller.security.authz.AllowedRoles
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.core.io.Resource
import org.springframework.core.io.support.PathMatchingResourcePatternResolver

/**
 * The role column check of the newest migration that sets it must list exactly the catalogue roles
 * (contracts/permissions/catalogue.yaml), so a role added to the catalogue without a migration fails the build.
 * Old migrations are never edited: a new role needs a new migration with [AllowedRoles.SQL_CHECK].
 */
class RoleMigrationTest {
    @Test
    fun `the newest role check equals the catalogue roles`() {
        val migrations = migrationsByVersion()
        migrations.shouldNotBeEmpty()
        val newest = migrations.mapNotNull { roleCheck(it.second) }.lastOrNull()
        newest shouldBe AllowedRoles.NAMES
    }

    private fun migrationsByVersion(): List<Pair<Int, String>> =
        PathMatchingResourcePatternResolver()
            .getResources("classpath*:db/migration/V*__*.sql")
            .map { version(it) to it.inputStream.use { stream -> String(stream.readAllBytes(), Charsets.UTF_8) } }
            .sortedBy { it.first }

    private fun version(resource: Resource): Int =
        resource.filename
            .orEmpty()
            .removePrefix("V")
            .substringBefore("__")
            .toInt()

    /** The names in the last `role in (...)` check of a migration, or null when it sets none. */
    private fun roleCheck(sql: String): Set<String>? =
        ROLE_CHECK
            .findAll(sql)
            .lastOrNull()
            ?.groupValues
            ?.get(1)
            ?.split(',')
            ?.map { it.trim().removeSurrounding("'") }
            ?.toSet()

    private companion object {
        val ROLE_CHECK = Regex("""check\s*\(\s*role\s+in\s*\(([^)]*)\)""", RegexOption.IGNORE_CASE)
    }
}
