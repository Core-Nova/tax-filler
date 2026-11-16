package bg.taxfiller.engine

import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.concurrent.ConcurrentHashMap

@SpringBootApplication
class EngineApplication

fun main(args: Array<String>) {
    runApplication<EngineApplication>(*args)
}

/** Rule packs are loaded once and never change while the service runs. */
@Component
class RulePacks {
    private val cache = ConcurrentHashMap<Int, Interview>()
    private val packs = ConcurrentHashMap<Int, RulePack>()

    fun pack(year: Int): RulePack =
        packs.computeIfAbsent(year) {
            try {
                RulePack.load(year)
            } catch (_: IllegalArgumentException) {
                throw NotFoundException("tax_year_not_supported")
            }
        }

    fun interview(year: Int): Interview = cache.computeIfAbsent(year) { Interview(pack(year)) }
}

data class NextRequest(
    val answers: Map<String, Any?> = emptyMap(),
    val at: String? = null,
)

data class ValidateRequest(
    val key: String,
    val value: Any?,
)

data class ValidateResponse(
    val valid: Boolean,
    val code: String? = null,
)

/**
 * Stateless: every call carries the answers it needs. A valid token is required, but no call
 * here reads or stores anyone's data, so there is no ownership to check.
 */
@RestController
class InterviewController(
    private val packs: RulePacks,
) {
    @PostMapping("/v1/{year}/interview/next")
    fun next(
        @PathVariable year: Int,
        @RequestBody body: NextRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): InterviewStep = packs.interview(year).next(body.answers, body.at)

    @PostMapping("/v1/{year}/interview/validate")
    fun validate(
        @PathVariable year: Int,
        @RequestBody body: ValidateRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidateResponse =
        when (val v = packs.interview(year).validate(body.key, body.value)) {
            Validation.Ok -> ValidateResponse(true)
            is Validation.Invalid -> ValidateResponse(false, v.code)
        }

    @GetMapping("/v1/{year}/questions")
    fun questions(
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RulePack = packs.pack(year)
}
