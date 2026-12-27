package bg.taxfiller.engine.service

import bg.taxfiller.engine.model.JurisdictionFlags
import bg.taxfiller.engine.model.JurisdictionListing
import bg.taxfiller.engine.model.OpenJurisdiction
import bg.taxfiller.engine.model.PackSource
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.engine.model.RegistryErrors
import bg.taxfiller.engine.model.RegistrySettings
import bg.taxfiller.engine.repository.PackRegistryRepository
import bg.taxfiller.engine.rules.PackBundles
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * The pack registry as the rest of the engine reads it (CY07).
 *
 * - [registerImagePacks]: at start, every pack built into the image (`rulepacks/<country>/<year>/`) that an adapter
 *   serves is registered when its version is not registered yet, with [RegistrySettings.seedStatus] (`open` by default,
 *   so an empty registry serves exactly what the image holds). A registered version keeps the status admins gave it. A
 *   pack with only the rules of a month (`scope: monthly`, TX26) is always registered as a draft.
 * - [requireServed]: the engine serves a jurisdiction's pack only while its version is open or closed; draft, retired,
 *   unregistered or not yet open answers 409 `jurisdiction_not_open`. The status is cached per instance for
 *   [RegistrySettings.cacheFor]; an approval on this instance clears it at once.
 * - [requireMonthServed]: the same for the VAT and payroll of a month, which a monthly draft may already answer.
 * - [jurisdictions]: the served packs whose country flag is on for the caller, with the default.
 */
@Service
class JurisdictionService(
    private val packs: RulePacks,
    private val adapters: JurisdictionRegistry,
    private val repository: PackRegistryRepository,
    private val flags: JurisdictionFlags,
    private val settings: RegistrySettings,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(JurisdictionService::class.java)
    private val cache = ConcurrentHashMap<Pair<JurisdictionKey, String>, Cached>()

    private data class Cached(
        val pack: RegisteredPack?,
        val until: Instant,
    )

    /** The image's packs this engine serves (an adapter for the country and year) or holds as a monthly draft (TX26). */
    fun imageKeys(): List<JurisdictionKey> = packs.keys().filter(::registrable)

    private fun registrable(key: JurisdictionKey): Boolean = adapters.supports(key) || monthlyDraft(key)

    private fun monthlyDraft(key: JurisdictionKey): Boolean = packs.monthlyOnly(key) && key.country in adapters.countries()

    fun registerImagePacks() {
        val now = clock.instant()
        imageKeys().forEach { key ->
            val version = packs.header(key).version
            val pack = imagePack(key, version, now)
            if (repository.insertIfAbsent(pack)) {
                log.info("pack registry: {} {} registered as {}", key, version, pack.status.code)
            }
        }
    }

    /**
     * Fails with 409 `jurisdiction_not_open` unless the image's pack of [key] is open or closed in the registry. A pack no
     * adapter serves is never registered and is left to the endpoint (its own 404 where it needs the adapter).
     */
    fun requireServed(key: JurisdictionKey) {
        if (registrable(key)) requireStatus(key) { it.served }
    }

    /** As [requireServed], for the rules of a month: a monthly draft serves them until it is retired (TX26). */
    fun requireMonthServed(key: JurisdictionKey) {
        if (!packs.monthlyOnly(key)) return requireServed(key)
        if (registrable(key)) requireStatus(key) { it != PackStatus.RETIRED }
    }

    private fun requireStatus(
        key: JurisdictionKey,
        allowed: (PackStatus) -> Boolean,
    ) {
        val now = clock.instant()
        val pack = cached(key, packs.header(key).version, now)
        if (pack == null || !allowed(pack.effectiveStatus(now))) {
            throw ConflictException(RegistryErrors.NOT_OPEN, "The tax year is not open")
        }
    }

    /** Forgets cached statuses, after a change was approved on this instance. */
    fun forget() = cache.clear()

    /**
     * Open and closed jurisdictions the caller may see (country flag on), in country and year order; the default is the
     * newest open year of the default country, else the newest open year of any country.
     */
    fun jurisdictions(principal: Principal): JurisdictionListing {
        val now = clock.instant()
        val roles = principal.roles.map { it.name }.toSet()
        val visible =
            imageKeys()
                .filter { flags.enabled(it.country, principal.subject, roles) }
                .mapNotNull { key -> listed(key, now) }
        val open = visible.filter { it.status == PackStatus.OPEN }
        val default =
            open.filter { it.pack.key.country == settings.defaultCountry }.maxByOrNull { it.pack.key.taxYear }
                ?: open.maxByOrNull { it.pack.key.taxYear }
        return JurisdictionListing(visible, default)
    }

    private fun listed(
        key: JurisdictionKey,
        now: Instant,
    ): OpenJurisdiction? {
        val header = packs.header(key)
        val pack = repository.find(key, header.version) ?: return null
        val status = pack.effectiveStatus(now)
        if (!status.served) return null
        return OpenJurisdiction(pack, status, header.currency.currencyCode, header.languages, header.filingDeadline)
    }

    private fun cached(
        key: JurisdictionKey,
        version: String,
        now: Instant,
    ): RegisteredPack? {
        val hit = cache[key to version]
        if (hit != null && now < hit.until) return hit.pack
        val pack = repository.find(key, version)
        cache[key to version] = Cached(pack, now.plus(settings.cacheFor))
        return pack
    }

    private fun imagePack(
        key: JurisdictionKey,
        version: String,
        now: Instant,
    ) = RegisteredPack(
        id = UUID.randomUUID(),
        key = key,
        packVersion = version,
        checksum = packs.checksum(key),
        status = if (packs.monthlyOnly(key)) PackStatus.DRAFT else settings.seedStatus,
        opensAt = null,
        closesAt = null,
        source = PackSource.IMAGE,
        bundleKey = PackBundles.imageKey(key),
        createdAt = now,
        statusChangedAt = now,
        publishedBy = null,
        publishedAt = null,
        approvedBy = null,
        approvedAt = null,
    )
}
