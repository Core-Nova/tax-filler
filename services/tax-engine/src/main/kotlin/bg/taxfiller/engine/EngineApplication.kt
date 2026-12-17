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

/**
 * Rule packs are loaded once and never change while the service runs. Every pack is keyed by country and tax year
 * ([PackKey], CY02); the year-only methods are what the `/v1/{year}/...` API uses and mean the default country.
 */
@Component
class RulePacks {
    private val cache = ConcurrentHashMap<PackKey, Interview>()
    private val packs = ConcurrentHashMap<PackKey, RulePack>()
    private val headers = ConcurrentHashMap<PackKey, PackHeader>()
    private val documentRules = ConcurrentHashMap<PackKey, DocumentRules>()
    private val forms = ConcurrentHashMap<PackKey, FormModel>()
    private val checksums = ConcurrentHashMap<PackKey, String>()
    private val deadlinePacks = ConcurrentHashMap<PackKey, DeadlinePack>()

    fun pack(year: Int): RulePack = pack(PackKey.of(year))

    fun pack(key: PackKey): RulePack =
        packs.computeIfAbsent(key) {
            try {
                RulePack.load(it)
            } catch (_: IllegalArgumentException) {
                throw NotFoundException("tax_year_not_supported")
            }
        }

    /** The header of a pack (`pack.yaml`, CY02), checked against its `questions.yaml`; a pack without one fails like [pack]. */
    fun header(key: PackKey): PackHeader =
        headers.computeIfAbsent(key) {
            val questions = pack(it)
            if (!PackHeader.exists(it)) throw NotFoundException("tax_year_not_supported")
            PackHeader.load(it).also { h -> h.requireMatches(it, questions) }
        }

    /** The form model of a year; a missing or wrong `form.yaml` fails with the reason (checked at start). */
    fun form(year: Int): FormModel = form(PackKey.of(year))

    fun form(key: PackKey): FormModel = forms.computeIfAbsent(key) { FormModel.load(it) }

    /** SHA-256 of the pack's files (H02); a pack that does not exist fails like [pack]. */
    fun checksum(year: Int): String = checksum(PackKey.of(year))

    fun checksum(key: PackKey): String {
        pack(key)
        return checksums.computeIfAbsent(key) { PackChecksum.of(it) }
    }

    /**
     * The deadlines, obligations and penalties of a year (`deadlines.yaml`, AX11). A year without a pack is 404
     * `tax_year_not_supported`; a pack without the file is 404 `deadlines_not_defined` (work-service: no deadlines).
     */
    fun deadlines(year: Int): DeadlinePack = deadlines(PackKey.of(year))

    fun deadlines(key: PackKey): DeadlinePack {
        pack(key)
        if (!DeadlinePack.exists(key)) throw NotFoundException("deadlines_not_defined")
        return deadlinePacks.computeIfAbsent(key) {
            DeadlinePack.load(it).also { d ->
                require(d.currency == pack(it).currency) { "deadlines.yaml of $it says currency ${d.currency}" }
            }
        }
    }

    fun interview(year: Int): Interview = interview(PackKey.of(year))

    fun interview(key: PackKey): Interview = cache.computeIfAbsent(key) { Interview(pack(it), checksum(it)) }

    fun documents(year: Int): DocumentRules = documents(PackKey.of(year))

    fun documents(key: PackKey): DocumentRules =
        documentRules.computeIfAbsent(key) {
            val questions = pack(it)
            if (RulePacks::class.java.getResource(it.file("documents.yaml")) == null) {
                throw NotFoundException("tax_year_not_supported")
            }
            DocumentRules.load(it, questions)
        }

    /**
     * Every rule pack on the classpath (`rulepacks/<country>/<year>/questions.yaml`) is loaded and checked at startup,
     * header included, so a bad file stops the service. A pack folder without `pack.yaml` is an error.
     */
    @PostConstruct
    fun validateAtStart() {
        PathMatchingResourcePatternResolver()
            .getResources("classpath:${PackKey.ROOT}/*/*/questions.yaml")
            .mapNotNull { PackKey.fromUrl(it.url.toString()) }
            .forEach { validate(it) }
    }

    private fun validate(key: PackKey) {
        require(PackHeader.exists(key)) { "rule pack $key has no ${PackHeader.FILE}" }
        header(key)
        interview(key)
        documents(key)
        form(key)
        if (DeadlinePack.exists(key)) deadlines(key)
        PackVersions.validate(PackVersions.loadHistory(key) + pack(key))
        log.info("rule pack {} version {} checksum {}", key, pack(key).version, checksum(key))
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
