// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Template` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Template(
    val id: UUID,
    val kind: String,
    val name: String,
    val status: String,
    val version: Int,
    val content: TemplateContent,
    val fields: List<String>,
    val createdAt: Instant,
    val updatedAt: Instant,
    val createdBy: String,
    val versions: List<TemplateVersion>? = null,
)
