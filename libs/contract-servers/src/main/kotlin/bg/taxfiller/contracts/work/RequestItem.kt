// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `RequestItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RequestItem(
    val id: UUID? = null,
    val title: String,
    val kind: String? = null,
    val period: String? = null,
    val note: String? = null,
    val required: Boolean? = null,
    val received: Boolean? = null,
    val documentId: UUID? = null,
    val state: String? = null,
    val docType: String? = null,
    val copy: Int? = null,
    val source: String? = null,
    val why: Map<String, String>? = null,
    val where: Map<String, String>? = null,
    val availableFrom: LocalDate? = null,
    val stateNote: String? = null,
    val rejectReason: RejectReason? = null,
    val portalKind: String? = null,
)
