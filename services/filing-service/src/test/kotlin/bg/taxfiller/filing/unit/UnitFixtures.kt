package bg.taxfiller.filing.unit

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.HealthDataGate
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/** Shared builders and in-memory stand-ins for the unit tests of the services (no Spring context, no database). */
object Json {
    val mapper = ObjectMapper()

    fun tree(text: String): JsonNode = mapper.readTree(text)
}

/** A synthetic case; every id is random and nothing in it is a real person's. */
fun aCase(
    id: UUID = UUID.randomUUID(),
    taxpayerId: UUID = UUID.randomUUID(),
    status: CaseStatus = CaseStatus.IN_PROGRESS,
    taxYear: Int = 2026,
    version: Int = 3,
) = TaxCase(
    id = id,
    taxpayerId = taxpayerId,
    taxYear = taxYear,
    country = "BG",
    currency = "EUR",
    status = status.wire,
    rulePackVersion = null,
    version = version,
    createdAt = Instant.parse("2027-01-10T08:00:00Z"),
    updatedAt = Instant.parse("2027-01-10T08:00:00Z"),
)

/** The taxpayer in person, holding no delegation. */
fun ownerOf(case: TaxCase) =
    Principal(
        subject = case.taxpayerId.toString(),
        actor = null,
        roles = emptySet(),
        scopes = emptySet(),
        taxYears = emptySet(),
        sessionId = null,
        delegationId = null,
    )

/** A delegate (token with `act`) holding [scopes]. */
fun delegateOf(
    case: TaxCase,
    scopes: Set<String> = setOf(Scopes.CASE_WRITE),
) = Principal(
    subject = case.taxpayerId.toString(),
    actor = UUID.randomUUID().toString(),
    roles = emptySet(),
    scopes = scopes,
    taxYears = setOf(case.taxYear),
    sessionId = null,
    delegationId = UUID.randomUUID().toString(),
)

/** Answers each engine call from fields the test sets, and remembers what it was asked. */
class StubEngineClient : EngineClient {
    /** Steps handed out in order; the last one repeats. */
    var steps: MutableList<JsonNode> = mutableListOf(Json.tree("""{"question":null,"done":true}"""))
    var validationProblem: String? = null
    var required: JsonNode = Json.tree("""{"documents":[]}""")
    var requiredFails = false
    var missingAnswer: JsonNode = Json.tree("""{"missing":[]}""")
    var missingFailure: RuntimeException? = null
    var fieldDefinitions: MutableMap<String, JsonNode> = mutableMapOf()
    val nextCalls = mutableListOf<Map<String, Any?>>()
    val validated = mutableListOf<Pair<String, Any?>>()

    override fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String?,
        view: String?,
    ): JsonNode {
        nextCalls.add(answers)
        return if (steps.size > 1) steps.removeAt(0) else steps.first()
    }

    override fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String? {
        validated.add(key to value)
        return validationProblem
    }

    override fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode = if (requiredFails) error("engine down") else required

    override fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode? = fieldDefinitions[docType]

    override fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = error("not used by these tests")

    override fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = missingFailure?.let { throw it } ?: missingAnswer
}

class RecordingUsage : CaseUsageEvents {
    val answered = mutableListOf<UUID>()
    val documentsStarted = mutableListOf<UUID>()
    val confirmed = mutableListOf<Triple<UUID, String, FieldCounts>>()

    override fun answered(case: TaxCase) {
        answered.add(case.id)
    }

    override fun documentsStarted(case: TaxCase) {
        documentsStarted.add(case.id)
    }

    override fun proposalConfirmed(
        case: TaxCase,
        docType: String,
        counts: FieldCounts,
    ) {
        confirmed.add(Triple(case.id, docType, counts))
    }
}

/** Remembers the delegate reads and the status events a service announced. */
class RecordingEvents : CaseEventRecorder {
    val reads = mutableListOf<DataCategory>()
    val statusMoves = mutableListOf<Pair<CaseStatus, CaseStatus>>()
    val approvalSteps = mutableListOf<CaseStatus>()

    override fun created(case: TaxCase) = Unit

    override fun statusChanged(
        case: TaxCase,
        from: CaseStatus,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    ) {
        statusMoves.add(from to to)
    }

    override fun approvalStep(
        case: TaxCase,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    ) {
        approvalSteps.add(to)
    }

    override fun documentsRequested(
        case: TaxCase,
        requestId: UUID,
        itemCount: Int,
        actor: UUID,
    ) = Unit

    override fun answersChanged(case: TaxCase) = Unit

    override fun delegateRead(
        case: TaxCase,
        principal: Principal,
        category: DataCategory,
    ) {
        reads.add(category)
    }
}

/** Identifiers with a toy scheme: a personal id is ten digits, a company id nine, an IBAN starts with two letters. */
class ToyIdentifiers : Identifiers {
    override fun normalise(
        kind: IdentifierKind,
        raw: String,
    ): String? {
        val compact = raw.replace(" ", "").uppercase()
        return compact.takeIf { scheme(kind, compact) != null }
    }

    override fun scheme(
        kind: IdentifierKind,
        value: String,
    ): String? =
        when (kind) {
            IdentifierKind.PERSONAL_ID -> "toy_personal".takeIf { value.matches(Regex("\\d{10}")) }
            IdentifierKind.COMPANY_ID -> "toy_company".takeIf { value.matches(Regex("\\d{9}")) }
            IdentifierKind.IBAN -> "toy_iban".takeIf { value.matches(Regex("[A-Z]{2}\\d{2}[A-Z0-9]{10,}")) }
        }
}

class FixedFlags(
    private val on: Boolean = false,
) : FeatureFlags {
    override fun enabled(
        key: String,
        subject: String?,
    ) = on
}

/** A [HealthDataGate] that lets everything through: the health-data rule (V13) off, as before it existed. */
object OpenHealthData : HealthDataGate {
    override fun checkAnswer(
        case: TaxCase,
        key: String,
        value: Any?,
    ) = Unit

    override fun checkDetails(
        case: TaxCase,
        details: TaxpayerDetails,
    ) = Unit

    override fun forEngine(
        case: TaxCase,
        input: EngineCaseInput,
    ) = input
}

/** Mockito's `any()` for a Kotlin parameter that cannot be null: registers the matcher, hands back a null the callee never reads. */
@Suppress("UNCHECKED_CAST")
fun <T> anyK(): T = org.mockito.ArgumentMatchers.any<T>() as T

/** [ArgumentCaptor.capture] for a Kotlin parameter that cannot be null. */
@Suppress("UNCHECKED_CAST")
fun <T> org.mockito.ArgumentCaptor<T>.captureK(): T = capture() as T
