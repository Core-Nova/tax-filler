// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `DetailField` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DetailField(
    val key: String,
    val type: String,
    val required: Boolean,
    val requiredWhen: String? = null,
    val identifier: String? = null,
    val validator: String? = null,
    val options: List<String>? = null,
    val pattern: String? = null,
    val maxLength: Int? = null,
    val maxItems: Int? = null,
    val sealed: Boolean,
    val fields: List<DetailField>? = null,
    val dataCategory: String? = null,
)
