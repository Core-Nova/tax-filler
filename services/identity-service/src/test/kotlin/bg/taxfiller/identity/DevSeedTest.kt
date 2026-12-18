package bg.taxfiller.identity

import bg.taxfiller.identity.config.DevSeedRunner
import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.DevSeedService
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.DefaultApplicationArguments
import java.nio.file.Files
import java.nio.file.Path

class DevSeedTest : IdentityTestBase() {
    @Autowired lateinit var seed: DevSeedService

    private fun runner(file: Path) = DevSeedRunner(seed, props.copy(devSeed = IdentityProperties.DevSeed(file.toString())))

    @Test
    fun `seeding creates the three staff accounts and writes their passwords only to the file`(
        @TempDir dir: Path,
    ) {
        val file = dir.resolve("dev-admins.env")
        runner(file).run(DefaultApplicationArguments())

        val lines = Files.readAllLines(file)
        val passwords = lines.filter { it.contains("_PASSWORD=") }.associate { it.substringBefore("_PASSWORD=") to it.substringAfter("=") }
        passwords.keys shouldContainExactlyInAnyOrder listOf("DEV_ADMIN", "DEV_SUPPORT", "DEV_ANALYST")
        passwords.values.forEach { (it.length >= 20) shouldBe true }
        passwords.values.toSet().size shouldBe 3

        val rolesByEmail =
            mapOf("admin@example.test" to Role.ADMIN, "support@example.test" to Role.SUPPORT, "analyst@example.test" to Role.ANALYST)
        rolesByEmail.forEach { (email, role) ->
            val id = userId(email)
            jdbc
                .sql("select role from role_assignment where user_id = ?")
                .param(id)
                .query(String::class.java)
                .list() shouldContainExactlyInAnyOrder listOf("TAX_USER", role.name)
            jdbc
                .sql("select email_verified from app_user where id = ?")
                .param(id)
                .query(Boolean::class.java)
                .single() shouldBe true
            val hash =
                jdbc
                    .sql("select password_hash from app_user where id = ?")
                    .param(id)
                    .query(String::class.java)
                    .single()
            hash shouldNotContain passwords.getValue(DevSeedRunner.ACCOUNTS.first { it.email == email }.key)
        }

        // a second run leaves existing accounts and the file alone
        val before = Files.readAllLines(file)
        runner(file).run(DefaultApplicationArguments())
        Files.readAllLines(file) shouldBe before
    }

    @Test
    fun `a lost file means new passwords for accounts that already exist`(
        @TempDir dir: Path,
    ) {
        val file = dir.resolve("dev-admins.env")
        runner(file).run(DefaultApplicationArguments())
        val first = Files.readAllLines(file)
        Files.delete(file)
        runner(file).run(DefaultApplicationArguments())
        (Files.readAllLines(file) == first) shouldBe false
        jdbc
            .sql("select count(*) from app_user where email = 'admin@example.test'")
            .query(Int::class.java)
            .single() shouldBe 1
    }
}
