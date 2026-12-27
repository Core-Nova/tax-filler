// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `JobTemplateData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JobTemplateData(
    val name: String,
    val serviceKey: String,
    val recurrence: String,
    val dueRule: String? = null,
    val dueDaysAfterPeriod: Int? = null,
    val leadDays: Int? = null,
    val checklist: List<String>? = null,
    val tasks: List<JobTemplateTask>? = null,
    val requestItems: List<JobTemplateRequestItem>? = null,
    val requestDaysBefore: Int? = null,
    val preparedBy: String? = null,
    val review: String? = null,
    val clientApproves: Boolean? = null,
    val pendingDueRule: String? = null,
)
