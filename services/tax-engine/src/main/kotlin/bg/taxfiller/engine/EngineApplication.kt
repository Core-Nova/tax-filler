package bg.taxfiller.engine

import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader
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
 * ([JurisdictionKey], CY02); the year-only methods are what the `/v1/{year}/...` API uses and mean the default country.
 */
@Component
class RulePacks {
    private val cache = ConcurrentHashMap<JurisdictionKey, Interview>()
    private val packs = ConcurrentHashMap<JurisdictionKey, RulePack>()
    private val headers = ConcurrentHashMap<JurisdictionKey, PackHeader>()
    private val jurisdictionPacks = ConcurrentHashMap<JurisdictionKey, JurisdictionPack>()
    private val documentRules = ConcurrentHashMap<JurisdictionKey, DocumentRules>()
    private val checksums = ConcurrentHashMap<JurisdictionKey, String>()
    private val deadlinePacks = ConcurrentHashMap<JurisdictionKey, DeadlinePack>()

    fun pack(year: Int): RulePack = pack(PackPaths.of(year))

    fun pack(key: JurisdictionKey): RulePack =
        packs.computeIfAbsent(key) {
            try {
                RulePack.load(it)
            } catch (_: IllegalArgumentException) {
                throw NotFoundException("tax_year_not_supported")
            }
        }

    /** The header of a pack (`pack.yaml`, CY02), checked against its `questions.yaml`; a pack without one fails like [pack]. */
    fun header(key: JurisdictionKey): PackHeader =
        headers.computeIfAbsent(key) {
            val questions = pack(it)
            if (!PackHeaders.exists(it)) throw NotFoundException("tax_year_not_supported")
            PackHeaders.load(it).also { h -> PackHeaders.requireMatches(h, it, questions) }
        }

    /**
     * The pack of [key] as a country adapter reads it (CY04): its header, checksum and files. Adapters read
     * `parameters.yaml`, `messages.yaml`, `form.yaml` and the like through it, never from the classpath themselves.
     */
    fun jurisdictionPack(key: JurisdictionKey): JurisdictionPack =
        jurisdictionPacks.computeIfAbsent(key) { ClasspathPack(header(it), checksum(it)) }

    /** Every pack key on the classpath (`rulepacks/<country>/<year>/questions.yaml`), in country and year order. */
    fun keys(): List<JurisdictionKey> =
        PathMatchingResourcePatternResolver()
            .getResources("classpath:${PackPaths.ROOT}/*/*/questions.yaml")
            .mapNotNull { PackPaths.fromUrl(it.url.toString()) }
            .sortedWith(compareBy({ it.country.value }, { it.taxYear }))

    /** SHA-256 of the pack's files (H02); a pack that does not exist fails like [pack]. */
    fun checksum(year: Int): String = checksum(PackPaths.of(year))

    fun checksum(key: JurisdictionKey): String {
        pack(key)
        return checksums.computeIfAbsent(key) { PackChecksum.of(it) }
    }

    /**
     * The deadlines, obligations and penalties of a year (`deadlines.yaml`, AX11). A year without a pack is 404
     * `tax_year_not_supported`; a pack without the file is 404 `deadlines_not_defined` (work-service: no deadlines).
     */
    fun deadlines(year: Int): DeadlinePack = deadlines(PackPaths.of(year))

    fun deadlines(key: JurisdictionKey): DeadlinePack {
        pack(key)
        if (!DeadlinePack.exists(key)) throw NotFoundException("deadlines_not_defined")
        return deadlinePacks.computeIfAbsent(key) {
            DeadlinePack.load(it).also { d ->
                require(d.currency == pack(it).currency) { "deadlines.yaml of $it says currency ${d.currency}" }
            }
        }
    }

    fun interview(year: Int): Interview = interview(PackPaths.of(year))

    fun interview(key: JurisdictionKey): Interview = cache.computeIfAbsent(key) { Interview(pack(it), checksum(it)) }

    fun documents(year: Int): DocumentRules = documents(PackPaths.of(year))

    fun documents(key: JurisdictionKey): DocumentRules =
        documentRules.computeIfAbsent(key) {
            val questions = pack(it)
            if (RulePacks::class.java.getResource(it.file("documents.yaml")) == null) {
                throw NotFoundException("tax_year_not_supported")
            }
            DocumentRules.load(it, questions)
        }

    /**
     * Every rule pack on the classpath (`rulepacks/<country>/<year>/questions.yaml`) is loaded and checked at startup,
     * header included, so a bad file stops the service. A pack folder without `pack.yaml` is an error. The files only an
     * adapter reads (parameters, messages, form) are checked by the adapter at start (config/JurisdictionConfig).
     */
    @PostConstruct
    fun validateAtStart() {
        keys().forEach { validate(it) }
    }

    private fun validate(key: JurisdictionKey) {
        require(PackHeaders.exists(key)) { "rule pack $key has no ${PackHeaders.FILE}" }
        header(key)
        interview(key)
        documents(key)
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
