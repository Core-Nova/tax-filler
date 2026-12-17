package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.model.Preparation
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Builds the immutable snapshot of a verified case and its hash, and checks a stored snapshot is still intact. */
@Component
class PreparationFactory(
    private val json: ObjectMapper,
    private val hasher: SnapshotHasher,
    private val access: PreparationAccess,
    private val clock: Clock,
) {
    /** What filing-service reported, unchanged; the service adds no value of its own. */
    fun create(
        principal: Principal,
        verified: VerifiedCase,
    ): Preparation {
        val snapshot = snapshotOf(verified)
        return Preparation(
            id = UUID.randomUUID(),
            caseId = verified.case.id,
            caseVersion = verified.case.version,
            taxYear = verified.case.taxYear,
            currency = verified.case.currency,
            rulePackVersion = verified.computation.rulePackVersion,
            taxpayerSub = access.subject(principal),
            preparedBy = access.actor(principal),
            createdAt = clock.instant().truncatedTo(ChronoUnit.MICROS),
            snapshot = snapshot,
            snapshotSha256 = hasher.sha256(snapshot),
            rulePackChecksum = verified.computation.rulePackChecksum,
        )
    }

    fun isIntact(preparation: Preparation): Boolean = hasher.sha256(preparation.snapshot) == preparation.snapshotSha256

    private fun snapshotOf(verified: VerifiedCase): JsonNode =
        json.createObjectNode().apply {
            put("caseId", verified.case.id.toString())
            put("caseVersion", verified.case.version)
            put("taxYear", verified.case.taxYear)
            put("currency", verified.case.currency)
            // only on a correction, so the snapshots (and hashes) of every original stay as they were
            if (verified.case.corrective) put("corrective", true)
            put("rulePackVersion", verified.computation.rulePackVersion)
            put("computedAt", verified.computation.computedAt)
            set<JsonNode>("computation", verified.computation.computation)
        }
}
