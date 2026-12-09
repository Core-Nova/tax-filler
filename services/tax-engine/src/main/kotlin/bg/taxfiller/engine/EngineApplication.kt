package bg.taxfiller.engine

import bg.taxfiller.engine.form.FormModel
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.annotation.JsonUnwrapped
import jakarta.annotation.PostConstruct
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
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

private val log = LoggerFactory.getLogger(RulePacks::class.java)

/** Rule packs are loaded once and never change while the service runs. */
@Component
class RulePacks {
    private val cache = ConcurrentHashMap<Int, Interview>()
    private val packs = ConcurrentHashMap<Int, RulePack>()
    private val documentRules = ConcurrentHashMap<Int, DocumentRules>()
    private val forms = ConcurrentHashMap<Int, FormModel>()
    private val checksums = ConcurrentHashMap<Int, String>()
    private val deadlinePacks = ConcurrentHashMap<Int, DeadlinePack>()

    fun pack(year: Int): RulePack =
        packs.computeIfAbsent(year) {
            try {
                RulePack.load(year)
            } catch (_: IllegalArgumentException) {
                throw NotFoundException("tax_year_not_supported")
            }
        }

    /** The form model of a year; a missing or wrong `form.yaml` fails with the reason (checked at start). */
    fun form(year: Int): FormModel = forms.computeIfAbsent(year) { FormModel.load(year) }

    /** SHA-256 of the year's pack files (H02); a year without a pack fails like [pack]. */
    fun checksum(year: Int): String {
        pack(year)
        return checksums.computeIfAbsent(year) { PackChecksum.ofYear(it) }
    }

    /**
     * The deadlines, obligations and penalties of a year (`deadlines.yaml`, AX11). A year without a pack is 404
     * `tax_year_not_supported`; a pack without the file is 404 `deadlines_not_defined` (work-service: no deadlines).
     */
    fun deadlines(year: Int): DeadlinePack {
        pack(year)
        if (!DeadlinePack.exists(year)) throw NotFoundException("deadlines_not_defined")
        return deadlinePacks.computeIfAbsent(year) {
            DeadlinePack.load(it).also { d ->
                require(d.currency == pack(it).currency) { "deadlines.yaml of $it says currency ${d.currency}" }
            }
        }
    }

    fun interview(year: Int): Interview = cache.computeIfAbsent(year) { Interview(pack(year), checksum(year)) }

    fun documents(year: Int): DocumentRules =
        documentRules.computeIfAbsent(year) {
            val questions = pack(year)
            if (RulePacks::class.java.getResource("/rulepacks/$year/documents.yaml") ==
                null
            ) {
                throw NotFoundException("tax_year_not_supported")
            }
            DocumentRules.load(year, questions)
        }

    /** Every rule pack on the classpath is loaded and checked at startup, so a bad file stops the service. */
    @PostConstruct
    fun validateAtStart() {
        PathMatchingResourcePatternResolver()
            .getResources("classpath:rulepacks/*/questions.yaml")
            .mapNotNull {
                Regex("rulepacks/(\\d{4})/")
                    .find(it.url.toString())
                    ?.groupValues
                    ?.get(1)
                    ?.toInt()
            }.forEach {
                interview(it)
                documents(it)
                form(it)
                if (DeadlinePack.exists(it)) deadlines(it)
                PackVersions.validate(PackVersions.loadHistory(it) + pack(it))
                log.info("rule pack {} version {} checksum {}", it, pack(it).version, checksum(it))
            }
    }
}

/** The rule pack as loaded, with the checksum of its files next to the version (H02). */
data class RulePackResponse(
    @field:JsonUnwrapped val pack: RulePack,
    val packChecksum: String,
)

data class NextRequest(
    val answers: Map<String, Any?> = emptyMap(),
    val at: String? = null,
    val view: String? = null,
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
    @PostMapping("/{year}/interview/next")
    @NoPermission(EngineAccess.STATELESS)
    fun next(
        @PathVariable year: Int,
        @RequestBody body: NextRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): InterviewStep = packs.interview(year).next(body.answers, body.at, body.view)

    @PostMapping("/{year}/interview/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable year: Int,
        @RequestBody body: ValidateRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidateResponse =
        when (val v = packs.interview(year).validate(body.key, body.value)) {
            Validation.Ok -> ValidateResponse(true)
            is Validation.Invalid -> ValidateResponse(false, v.code)
        }

    @GetMapping("/{year}/questions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun questions(
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RulePackResponse = RulePackResponse(packs.pack(year), packs.checksum(year))
}

data class RequiredDocumentsRequest(
    val answers: Map<String, Any?> = emptyMap(),
)

/** Which documents a return needs, and what the fields of each mean. Stateless like the interview. */
@RestController
class DocumentsController(
    private val packs: RulePacks,
) {
    @PostMapping("/{year}/documents/required")
    @NoPermission(EngineAccess.STATELESS)
    fun required(
        @PathVariable year: Int,
        @RequestBody body: RequiredDocumentsRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RequiredDocuments = RequiredDocuments(packs.documents(year).required(body.answers))

    @GetMapping("/{year}/documents/fields/{docType}")
    @NoPermission(EngineAccess.RULE_PACK)
    fun fields(
        @PathVariable year: Int,
        @PathVariable docType: String,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): DocumentFields = packs.documents(year).fieldsOf(docType) ?: throw NotFoundException("document_type_unknown")
}
