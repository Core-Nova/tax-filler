package bg.taxfiller.web.versioning

import org.springframework.web.bind.annotation.RestController
import org.springframework.web.method.HandlerTypePredicate
import org.springframework.web.servlet.config.annotation.PathMatchConfigurer
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.util.function.Predicate

/**
 * Keeps a controller outside the `/v1` prefix (PV14): login pages and other paths browsers open directly, and
 * development helpers. Every other `@RestController` is served under [ApiVersionConfigurer.prefix].
 * `scripts/kotlin-endpoints.mjs` reads this annotation by name; the list of exclusions is in contracts/README.md.
 */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class Unversioned

/** Serves every `@RestController` not marked [Unversioned] under one path prefix, in one place for all services. */
class ApiVersionConfigurer(
    val prefix: String,
) : WebMvcConfigurer {
    override fun configurePathMatch(configurer: PathMatchConfigurer) {
        if (prefix.isBlank()) return
        configurer.addPathPrefix(prefix, VERSIONED)
    }

    companion object {
        const val DEFAULT_PREFIX = "/v1"

        private val VERSIONED: Predicate<Class<*>> =
            HandlerTypePredicate
                .forAnnotation(RestController::class.java)
                .and { type -> !type.isAnnotationPresent(Unversioned::class.java) }
    }
}
