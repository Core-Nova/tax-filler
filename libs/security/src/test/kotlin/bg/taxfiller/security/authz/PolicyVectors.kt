package bg.taxfiller.security.authz

import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import java.io.File
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** One case of contracts/permissions/vectors.yaml, already turned into decider inputs. */
data class PolicyVector(
    val name: String,
    val subject: Subject,
    val permission: Permission,
    val resource: Resource,
    val context: DecisionContext,
    val expected: Decision,
)

/** Reads the shared decision vectors; the shape is documented in contracts/permissions/README.md. */
@Suppress("UNCHECKED_CAST")
object PolicyVectors {
    private val SUBJECT_KEYS =
        setOf(
            "sub",
            "actor",
            "roles",
            "grant",
            "amr",
            "azp",
            "breakGlassTicket",
            "breakGlassSubject",
            "service",
            "ws",
            "wsRoles",
            "tier",
        )
    private val RESOURCE_KEYS =
        setOf("type", "id", "owner", "taxYear", "locked", "firm", "client", "country", "workspace", "jurisdictionOpen")
    private val CONTEXT_KEYS = setOf("now", "revokedGrants", "inactiveMembers", "restrictedClients", "portalAccess", "slots")
    private val GRANT_KEYS = setOf("id", "scopes", "taxYears", "expiresAt", "countries")
    private val SLOT_KEYS = setOf("used", "limit", "held")
    private val CASE_KEYS = setOf("name", "subject", "permission", "resource", "context", "expect")

    /** The vectors file of the repository (the test task passes its folder as `permissions.dir`). */
    fun file(): File = File(System.getProperty("permissions.dir"), "vectors.yaml")

    fun load(file: File = file()): List<PolicyVector> {
        val root = Yaml(SafeConstructor(LoaderOptions())).load<Map<String, Any?>>(file.readText())
        require(root["version"] == 1) { "unknown vectors version ${root["version"]}" }
        val defaults = root["context"] as Map<String, Any?>
        val subjects = (root["subjects"] as Map<String, Map<String, Any?>>).mapValues { subject(it.value) }
        val resources = (root["resources"] as Map<String, Map<String, Any?>>).mapValues { resource(it.value) }
        return (root["cases"] as List<Map<String, Any?>>).map { case ->
            require(case.keys.all { it in CASE_KEYS }) { "unknown key in case ${case["name"]}" }
            PolicyVector(
                name = case["name"] as String,
                subject = requireNotNull(subjects[case["subject"]]) { "unknown subject ${case["subject"]}" },
                permission = requireNotNull(Permission.fromKey(case["permission"] as String)) { "${case["permission"]}" },
                resource = requireNotNull(resources[case["resource"]]) { "unknown resource ${case["resource"]}" },
                context = context(defaults + (case["context"] as Map<String, Any?>? ?: emptyMap())),
                expected = expected(case["expect"] as Map<String, Any?>),
            )
        }
    }

    private fun subject(raw: Map<String, Any?>): Subject {
        require(raw.keys.all { it in SUBJECT_KEYS }) { "unknown subject key in $raw" }
        val service = raw["service"] as String?
        if (service != null) return Subject.Service(service)
        return Subject.Person(
            sub = raw["sub"] as String,
            actor = raw["actor"] as String?,
            roles = strings(raw["roles"]).map { CatalogueRole.valueOf(it) }.toSet(),
            grant = (raw["grant"] as Map<String, Any?>?)?.let { grant(it) },
            amr = strings(raw["amr"]),
            azp = raw["azp"] as String?,
            breakGlassTicket = raw["breakGlassTicket"] as String?,
            breakGlassSubject = raw["breakGlassSubject"] as String?,
            ws = raw["ws"] as String?,
            wsRoles = strings(raw["wsRoles"]),
            tier = raw["tier"] as String?,
        )
    }

    private fun grant(raw: Map<String, Any?>): Grant {
        require(raw.keys.all { it in GRANT_KEYS }) { "unknown grant key in $raw" }
        return Grant(
            id = raw["id"] as String,
            scopes = strings(raw["scopes"]),
            taxYears = ((raw["taxYears"] as List<Int>?) ?: emptyList()).toSet(),
            expiresAt = (raw["expiresAt"] as String?)?.let { Instant.parse(it) },
            countries = strings(raw["countries"]).ifEmpty { Grant.DEFAULT_COUNTRIES },
        )
    }

    private fun resource(raw: Map<String, Any?>): Resource {
        require(raw.keys.all { it in RESOURCE_KEYS }) { "unknown resource key in $raw" }
        return Resource(
            type = raw["type"] as String,
            id = raw["id"] as String,
            owner = raw["owner"] as String?,
            taxYear = raw["taxYear"] as Int?,
            locked = raw["locked"] as Boolean? ?: false,
            firm = raw["firm"] as String?,
            client = raw["client"] as String?,
            country = raw["country"] as String?,
            workspace = raw["workspace"] as String?,
            jurisdictionOpen = raw["jurisdictionOpen"] as Boolean? ?: false,
        )
    }

    private fun context(raw: Map<String, Any?>): DecisionContext {
        require(raw.keys.all { it in CONTEXT_KEYS }) { "unknown context key in $raw" }
        return DecisionContext(
            clock = Clock.fixed(Instant.parse(raw["now"] as String), ZoneOffset.UTC),
            revokedGrantIds = strings(raw["revokedGrants"]),
            inactiveMembers = strings(raw["inactiveMembers"]),
            restrictedClients = (raw["restrictedClients"] as Map<String, Any?>? ?: emptyMap()).mapValues { strings(it.value) },
            portalAccess =
                (raw["portalAccess"] as Map<String, Map<String, Any?>>? ?: emptyMap()).mapValues { contact ->
                    contact.value.mapValues { rights ->
                        strings(rights.value).map { requireNotNull(Permission.fromKey(it)) { it } }.toSet()
                    }
                },
            slots = (raw["slots"] as Map<String, Any?>?)?.let { slots(it) },
        )
    }

    private fun slots(raw: Map<String, Any?>): SlotFacts {
        require(raw.keys.all { it in SLOT_KEYS }) { "unknown slots key in $raw" }
        return SlotFacts(used = raw["used"] as Int, limit = raw["limit"] as Int, held = raw["held"] as Boolean? ?: false)
    }

    private fun expected(raw: Map<String, Any?>): Decision =
        when (raw["decision"]) {
            "allow" ->
                Decision.Allow(
                    relationship = requireNotNull(RelationshipKind.fromKey(raw["relationship"] as String)),
                    bundle = raw["bundle"] as String,
                    needsSecondApprover = raw["needsSecondApprover"] as Boolean? ?: false,
                )
            "deny" -> Decision.Deny(DenyReason.entries.single { it.code == raw["reason"] })
            else -> error("unknown decision ${raw["decision"]}")
        }

    private fun strings(raw: Any?): Set<String> = ((raw as List<String>?) ?: emptyList()).toSet()
}
