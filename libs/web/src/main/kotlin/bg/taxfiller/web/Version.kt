package bg.taxfiller.web

import bg.taxfiller.web.versioning.Unversioned
import org.springframework.core.env.Environment
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** The answer of `GET /version` (PV22): which build runs. Compared across services on the admin System page. */
data class VersionInfo(
    val service: String,
    val version: String,
    val commit: String,
    val builtAt: String,
)

/** Where the build identity comes from: the environment the image was built or deployed with, never the source. */
fun interface VersionInfoSource {
    fun current(): VersionInfo
}

/** Reads `TAXFILLER_VERSION`, `TAXFILLER_COMMIT` and `TAXFILLER_BUILT_AT`; the service name is `spring.application.name`. */
class EnvironmentVersionInfoSource(
    private val environment: Environment,
) : VersionInfoSource {
    override fun current() =
        VersionInfo(
            service = environment.getProperty("spring.application.name").orEmpty().ifBlank { "unknown" },
            version = value("TAXFILLER_VERSION", "dev"),
            commit = value("TAXFILLER_COMMIT", "unknown"),
            builtAt = value("TAXFILLER_BUILT_AT", "unknown"),
        )

    private fun value(
        name: String,
        default: String,
    ) = environment.getProperty(name).orEmpty().ifBlank { default }
}

/** `GET /version`, public like health: no token, no personal data. Enabled in every service by [WebAutoConfiguration]. */
@RestController
@Unversioned
class VersionController(
    private val source: VersionInfoSource,
) {
    @GetMapping("/version")
    fun version(): VersionInfo = source.current()
}
