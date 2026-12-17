package bg.taxfiller.engine

import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.CarryOverMap
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionErrorCodes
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
 * ([JurisdictionKey], CY02). The API names both (`/v1/{country}/{year}/...`, CY05; [key] checks the country); the
 * year-only methods mean the default country, as the deprecated `/v1/{year}/...` alias does.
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
    private val carryOverMaps = ConcurrentHashMap<JurisdictionKey, CarryOverMap>()

    /** The countries that have at least one pack on the classpath, read once. */
    private val countries: Set<CountryCode> by lazy { keys().map { it.country }.toSet() }

    /**
     * The key of a jurisdiction named in a path (CY05). A malformed country or one without any pack is 404
     * `jurisdiction_not_supported`; a known country with a year that has no pack stays 404 `tax_year_not_supported`
     * (the loaders below), as the year-only API always answered.
     */
    fun key(
        country: String,
        year: Int,
    ): JurisdictionKey {
        val code = runCatching { CountryCode.of(country) }.getOrNull()
        if (code == null || code !in countries) throw NotFoundException(JurisdictionErrorCodes.NOT_SUPPORTED)
        return JurisdictionKey(code, year)
    }

    /** Whether the classpath has a pack for [key] (`rulepacks/<country>/<year>/questions.yaml`). */
    fun has(key: JurisdictionKey): Boolean = key in keySet

    private val keySet: Set<JurisdictionKey> by lazy { keys().toSet() }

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

    /**
     * Every pack key on the classpath (`rulepacks/<country>/<year>/questions.yaml`), in country and year order. Every
     * classpath root is searched (`classpath*:`, CY21): with `classpath:` only the first root holding `rulepacks/` was,
     * so a pack in another jar (a country's own module) was never found.
     */
    fun keys(): List<JurisdictionKey> =
        PathMatchingResourcePatternResolver()
            .getResources("classpath*:${PackPaths.ROOT}/*/*/questions.yaml")
            .mapNotNull { PackPaths.fromUrl(it.url.toString()) }
            .distinct()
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

    /**
     * The carry-over map of a year (`carryover.yaml`, CY08): which answers of the year before may prefill this year's.
     * A year without a pack is 404 `tax_year_not_supported`; a pack without the file is 404 `carryover_not_defined`.
     */
    fun carryOver(key: JurisdictionKey): CarryOverMap {
        val questions = pack(key)
        if (!CarryOverMap.exists(key)) throw NotFoundException("carryover_not_defined")
        return carryOverMaps.computeIfAbsent(key) { CarryOverMap.load(it, questions) }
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
        val languages = header(key).languages
        interview(key)
        PackLanguages.require("documents.yaml of $key", languages, documents(key).texts())
        if (DeadlinePack.exists(key)) {
            PackLanguages.require(
                "deadlines.yaml of $key",
                languages,
                deadlines(key).deadlines.map {
                    "deadlines.${it.key}.title" to
                        it.title
                },
            )
        }
        val messages = RulePacks::class.java.getResourceAsStream(key.file(PackUi.FILE))?.use { it.readBytes() }
        PackLanguages.require("${PackUi.FILE} of $key", languages, PackLanguages.messageTexts(messages))
        if (CarryOverMap.exists(key)) carryOver(key)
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
 * here reads or stores anyone's data, so there is no ownership to check. The path names the jurisdiction
 * (`/v1/{country}/{year}/...`, CY05); the year-only paths are the deprecated alias in `LegacyYearController`.
 */
@RestController
class InterviewController(
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/interview/next")
    @NoPermission(EngineAccess.STATELESS)
    fun next(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: NextRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): InterviewStep = packs.interview(packs.key(country, year)).next(body.answers, body.at, body.view)

    @PostMapping("/{country}/{year}/interview/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: ValidateRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidateResponse =
        when (val v = packs.interview(packs.key(country, year)).validate(body.key, body.value)) {
            Validation.Ok -> ValidateResponse(true)
            is Validation.Invalid -> ValidateResponse(false, v.code)
        }

    @GetMapping("/{country}/{year}/questions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun questions(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RulePackResponse {
        val key = packs.key(country, year)
        return RulePackResponse(packs.pack(key), packs.checksum(key))
    }
}

data class RequiredDocumentsRequest(
    val answers: Map<String, Any?> = emptyMap(),
)

/** Which documents a return needs, and what the fields of each mean. Stateless like the interview. */
@RestController
class DocumentsController(
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/documents/required")
    @NoPermission(EngineAccess.STATELESS)
    fun required(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: RequiredDocumentsRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RequiredDocuments = RequiredDocuments(packs.documents(packs.key(country, year)).required(body.answers))

    @GetMapping("/{country}/{year}/documents/fields/{docType}")
    @NoPermission(EngineAccess.RULE_PACK)
    fun fields(
        @PathVariable country: String,
        @PathVariable year: Int,
        @PathVariable docType: String,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): DocumentFields = packs.documents(packs.key(country, year)).fieldsOf(docType) ?: throw NotFoundException("document_type_unknown")
}
