package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.service.DevSeedService
import bg.taxfiller.identity.service.SeedAccount
import bg.taxfiller.security.Role
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.context.annotation.Profile
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path

/**
 * Development only (profiles dev and local): makes sure an ADMIN, a SUPPORT and an ANALYST account
 * exist and writes their random passwords to a git-ignored file. An account whose line is already in
 * the file is left alone; if the file is lost the passwords are reset and written again. Passwords
 * are never logged.
 */
@Component
@Profile("dev", "local")
class DevSeedRunner(
    private val seed: DevSeedService,
    private val props: IdentityProperties,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(DevSeedRunner::class.java)

    override fun run(args: ApplicationArguments) {
        val file = Path.of(props.devSeed.file)
        val onFile = readPasswords(file)
        val missing = ACCOUNTS.filter { onFile[it.key].isNullOrBlank() || !seed.exists(it.email) }
        if (missing.isEmpty()) return
        val fresh = seed.provision(missing)
        write(file, onFile + fresh)
        log.info("development staff accounts provisioned count={} file={}", fresh.size, file.toAbsolutePath())
    }

    /** Reads the `<KEY>_PASSWORD=value` lines into key -> password. */
    private fun readPasswords(file: Path): Map<String, String> =
        if (Files.exists(file)) {
            Files
                .readAllLines(file)
                .filter { it.contains("_PASSWORD=") && !it.startsWith("#") }
                .associate { it.substringBefore("_PASSWORD=") to it.substringAfter("_PASSWORD=") }
        } else {
            emptyMap()
        }

    private fun write(
        file: Path,
        passwords: Map<String, String>,
    ) {
        val lines =
            buildList {
                add(
                    "# Development staff accounts. Generated; git-ignored; sign in at the admin client. Delete the file to reset the passwords.",
                )
                ACCOUNTS.forEach { account ->
                    add("${account.key}_EMAIL=${account.email}")
                    add("${account.key}_PASSWORD=${passwords[account.key].orEmpty()}")
                }
            }
        Files.write(file, lines)
    }

    companion object {
        val ACCOUNTS =
            listOf(
                SeedAccount("DEV_ADMIN", "admin@example.test", Role.ADMIN),
                SeedAccount("DEV_SUPPORT", "support@example.test", Role.SUPPORT),
                SeedAccount("DEV_ANALYST", "analyst@example.test", Role.ANALYST),
            )
    }
}
