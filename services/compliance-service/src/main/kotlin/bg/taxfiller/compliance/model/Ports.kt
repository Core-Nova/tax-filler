package bg.taxfiller.compliance.model

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * The contract shape of each record type's `data`: checks a merged edit against the type's `*Data` schema and returns
 * it normalised (known fields only, nulls left out). Throws [ValidationFailedException].
 */
fun interface RecordDataShape {
    fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode
}

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val COMPLIANCE = "firm.compliance"

        /** AF33: the expiry alerts of identity documents in AML files ([bg.taxfiller.compliance.service.IdExpiryService]). */
        const val AML_ID_EXPIRY = "firm.aml_id_expiry"
    }
}

/**
 * Seals the personal fields of a record (risk answers, beneficial owners) with AES-GCM under the field key from config.
 * The associated data binds a value to its firm, record type and id, so a sealed value copied elsewhere fails to
 * open. Never logs or reports a value.
 */
interface FieldCipher {
    /** The key id new values are sealed with (the re-seal job moves every other id to it, P07). */
    val activeKeyId: String

    /** The sealed form of [plaintext] and the id of the key it was sealed with. */
    fun seal(
        plaintext: String,
        binding: String,
    ): SealedValue

    fun open(
        value: SealedValue,
        binding: String,
    ): String

    /**
     * A keyed index of [value] (hex HMAC-SHA256 under a key derived from the active field key), so an exact value can
     * be found without storing it. Records written before a rotation keep the index of their old key until the re-seal
     * job recomputes it (P07); a search matches [indexes].
     */
    fun index(value: String): String

    /** The index of [value] under every configured key, the active one first: what a search matches during a rotation. */
    fun indexes(value: String): List<String>
}

/** A sealed value: the key id and base64 of IV and ciphertext. */
data class SealedValue(
    val keyId: String,
    val payload: String,
)

/** The risk answers of a file (contract `AmlAnswers`): main country (ISO 3166), cash business, PEP, ownership structure. */
data class RiskAnswers(
    val country: String,
    val cash: String,
    val pep: String,
    val owners: String,
)

/** A rating and the answer keys that raised it (`country`, `cash`, `pep`, `owners`). */
data class RiskResult(
    val rating: String,
    val reasons: List<String>,
)

/**
 * Rates a file from its risk answers. The weights and thresholds are the firm's AML rules; the one implementation
 * today carries the demo's placeholder scoring, marked `[verify]` until checked against ЗМИП and its rules.
 */
fun interface RiskScoring {
    fun rate(answers: RiskAnswers): RiskResult
}

/** Who screens the people of a file against PEP and sanctions lists, for which file, and on whose behalf. */
data class ScreeningRequest(
    val firmId: UUID,
    val amlFileId: UUID,
    val requestedBy: String,
)

/** How a screening was done (`manual`) and who answers for it (an account id). */
data class ScreeningOutcome(
    val method: String,
    val checkedBy: String,
)

/**
 * Screens the people of a file against PEP and sanctions lists when its `pep` check is recorded as done. Screening
 * against real lists is out of scope: the one implementation is manual (the member who ticks the check answers for
 * it). A list provider would replace the bean, never the services.
 */
fun interface ScreeningProvider {
    fun screen(request: ScreeningRequest): ScreeningOutcome
}
