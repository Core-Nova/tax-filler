// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `CorrectionState` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorrectionState(
    val caseId: UUID,
    val kind: String,
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    val openCorrectionId: UUID? = null,
    val canStart: Boolean,
    val blockedBy: String? = null,
    val phase: String,
    val noticeRequired: Boolean,
    val window: CorrectionWindow? = null,
)
