package bg.taxfiller.security.authz

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import java.io.File
import java.time.Instant
import java.util.UUID

/** Runs every case of contracts/permissions/decision-records.yaml against [DecisionRecords] and [DecisionSampling]. */
@Suppress("UNCHECKED_CAST")
class DecisionRecordsTest {
    private val nullClient = "\"clientId\":null,"

    private val yaml = Yaml(SafeConstructor(LoaderOptions()))
    private val caseKeys =
        setOf(
            "name",
            "subject",
            "permission",
            "resource",
            "decision",
            "decisionId",
            "requestId",
            "traceId",
            "service",
            "time",
            "sampling",
            "draw",
            "expect",
        )

    @Test
    fun `the canonical form leaves out a null owner and keeps a set one`() {
        val record =
            DecisionRecords.of(
                DecisionInput(
                    Subject.Person("00000000-0000-4000-8000-0000000000a1"),
                    Permission.CASE_READ,
                    Resource("platform", "-", null),
                    Decision.Deny(DenyReason.PERMISSION_MISSING),
                ),
                DecisionMeta(
                    UUID.fromString("10000000-0000-4000-8000-000000000001"),
                    Instant.parse("2026-11-29T10:15:30.123Z"),
                    "filing-service",
                ),
            )
        DecisionRecords.toJson(record).contains("\"owner\":null") shouldBe true
        DecisionRecords.canonicalJson(record) shouldBe
            DecisionRecords
                .toJson(record)
                .replace("\"owner\":null,", "")
                .replace("\"firmId\":null,", "")
                .replace(nullClient, "")
        val owned = record.copy(owner = "00000000-0000-4000-8000-0000000000a1")
        DecisionRecords.canonicalJson(owned) shouldBe
            DecisionRecords.toJson(owned).replace("\"firmId\":null,", "").replace(nullClient, "")
    }

    @Test
    fun `the canonical form leaves out a null firm and keeps a set one`() {
        val record =
            DecisionRecords.of(
                DecisionInput(
                    Subject.Person("00000000-0000-4000-8000-0000000000f2"),
                    Permission.JOB_READ,
                    Resource("job", "00000000-0000-4000-8000-0000000000f4", null, firm = "00000000-0000-4000-8000-0000000000f1"),
                    Decision.Deny(DenyReason.PERMISSION_MISSING),
                ),
                DecisionMeta(
                    UUID.fromString("10000000-0000-4000-8000-000000000002"),
                    Instant.parse("2026-11-29T10:15:30.123Z"),
                    "filing-service",
                ),
            )
        record.firmId shouldBe "00000000-0000-4000-8000-0000000000f1"
        DecisionRecords.canonicalJson(record) shouldBe DecisionRecords.toJson(record).replace("\"owner\":null,", "").replace(nullClient, "")
        val outside = record.copy(firmId = null)
        DecisionRecords.canonicalJson(outside) shouldBe
            DecisionRecords
                .toJson(outside)
                .replace("\"owner\":null,", "")
                .replace("\"firmId\":null,", "")
                .replace(nullClient, "")
    }

    @Test
    fun `the canonical form leaves out a null client and keeps a set one (AF28)`() {
        val record =
            DecisionRecords.of(
                DecisionInput(
                    Subject.Person("00000000-0000-4000-8000-0000000000f2"),
                    Permission.JOB_READ,
                    Resource(
                        "job",
                        "00000000-0000-4000-8000-0000000000f4",
                        null,
                        firm = "00000000-0000-4000-8000-0000000000f1",
                        client = "00000000-0000-4000-8000-0000000000f6",
                    ),
                    Decision.Deny(DenyReason.PERMISSION_MISSING),
                ),
                DecisionMeta(
                    UUID.fromString("10000000-0000-4000-8000-000000000003"),
                    Instant.parse("2026-11-29T10:15:30.123Z"),
                    "work-service",
                ),
            )
        record.clientId shouldBe "00000000-0000-4000-8000-0000000000f6"
        DecisionRecords.canonicalJson(record) shouldBe DecisionRecords.toJson(record).replace("\"owner\":null,", "")
        val outside = record.copy(clientId = null)
        DecisionRecords.canonicalJson(outside) shouldBe
            DecisionRecords.toJson(outside).replace("\"owner\":null,", "").replace(nullClient, "")
    }

    @TestFactory
    fun `every shared example builds the expected record`(): List<DynamicTest> {
        val root = yaml.load<Map<String, Any?>>(File(System.getProperty("permissions.dir"), "decision-records.yaml").readText())
        root["version"] shouldBe 1
        val defaults = root["defaults"] as Map<String, Any?>
        val subjects = root["subjects"] as Map<String, Map<String, Any?>>
        val resources = root["resources"] as Map<String, Map<String, Any?>>
        return (root["cases"] as List<Map<String, Any?>>).map { case ->
            DynamicTest.dynamicTest(case["name"] as String) {
                require(case.keys.all { it in caseKeys }) { "unknown key in ${case["name"]}" }
                check(case, defaults + case.filterKeys { it in setOf("service", "time", "sampling") }, subjects, resources)
            }
        }
    }

    private fun check(
        case: Map<String, Any?>,
        settings: Map<String, Any?>,
        subjects: Map<String, Map<String, Any?>>,
        resources: Map<String, Map<String, Any?>>,
    ) {
        val subject = subject(requireNotNull(subjects[case["subject"]]))
        val decision = decision(case["decision"] as Map<String, Any?>)
        val input =
            DecisionInput(
                subject,
                requireNotNull(Permission.fromKey(case["permission"] as String)),
                resource(requireNotNull(resources[case["resource"]])),
                decision,
            )
        val meta =
            DecisionMeta(
                UUID.fromString(case["decisionId"] as String),
                Instant.parse(settings["time"] as String),
                settings["service"] as String,
                case["requestId"] as String?,
                case["traceId"] as String?,
            )
        val record = DecisionRecords.of(input, meta)
        val expect = case["expect"] as Map<String, Any?>
        yaml.load<Map<String, Any?>>(DecisionRecords.toJson(record)) shouldBe expect["record"]
        val rates = settings["sampling"] as Map<String, Number>
        val sampling = DecisionSampling(rates.getValue("ownerReadRate").toDouble(), rates.getValue("ownerWriteRate").toDouble())
        sampling.keeps(record, (case["draw"] as Number).toDouble()) shouldBe expect["recorded"]
        DecisionAudit.failsClosed(subject, decision) shouldBe expect["failsClosed"]
    }

    private fun subject(raw: Map<String, Any?>): Subject {
        val service = raw["service"] as String?
        if (service != null) return Subject.Service(service)
        val roles = (raw["roles"] as List<String>? ?: emptyList()).map { CatalogueRole.valueOf(it) }.toSet()
        val wsRoles = (raw["wsRoles"] as List<String>? ?: emptyList()).toSet()
        return Subject.Person(
            sub = raw["sub"] as String,
            actor = raw["actor"] as String?,
            roles = roles,
            ws = raw["ws"] as String?,
            wsRoles = wsRoles,
        )
    }

    private fun resource(raw: Map<String, Any?>): Resource =
        Resource(
            raw["type"] as String,
            raw["id"] as String,
            raw["owner"] as String?,
            raw["taxYear"] as Int?,
            firm = raw["firm"] as String?,
            client = raw["client"] as String?,
        )

    private fun decision(raw: Map<String, Any?>): Decision =
        if (raw["decision"] == "deny") {
            Decision.Deny(DenyReason.entries.first { it.code == raw["reason"] })
        } else {
            Decision.Allow(
                requireNotNull(RelationshipKind.fromKey(raw["relationship"] as String)),
                raw["bundle"] as String,
                raw["needsSecondApprover"] as Boolean? ?: false,
            )
        }
}
