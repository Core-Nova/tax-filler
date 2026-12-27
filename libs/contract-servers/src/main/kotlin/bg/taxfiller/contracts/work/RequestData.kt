// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `RequestData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RequestData(
    val title: String? = null,
    val clientId: UUID,
    val entityIds: List<UUID>? = null,
    val jobId: UUID? = null,
    val due: LocalDate? = null,
    val channels: List<String>? = null,
    val templateId: UUID? = null,
    val reminders: Int? = null,
    val sentOn: LocalDate? = null,
    val autoReminders: Int? = null,
    val lastReminderOn: LocalDate? = null,
    val kind: String? = null,
    val caseId: UUID? = null,
    val items: List<RequestItem>,
)
