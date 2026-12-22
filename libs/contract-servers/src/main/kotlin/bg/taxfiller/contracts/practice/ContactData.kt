// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `ContactData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ContactData(
    val clientId: UUID,
    val name: String,
    val email: String? = null,
    val phone: String? = null,
    val language: String? = null,
    val roles: List<ContactDataRolesItem>,
    val newsConsent: ContactDataNewsConsent? = null,
)
