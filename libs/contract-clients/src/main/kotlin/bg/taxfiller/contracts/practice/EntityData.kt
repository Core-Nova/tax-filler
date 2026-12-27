// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `EntityData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class EntityData(
    val clientId: UUID,
    val name: String,
    val entityKind: String,
    val registerId: String? = null,
    val vatRegistered: Boolean? = null,
    val yearEnd: String? = null,
    val sizeClass: String? = null,
    val sizeClassAsOf: LocalDate? = null,
    val employees: Int? = null,
)
