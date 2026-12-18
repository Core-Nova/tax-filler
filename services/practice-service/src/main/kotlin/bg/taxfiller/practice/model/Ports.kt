package bg.taxfiller.practice.model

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

/** The bearer token of the request being served (already verified), to ask another service as the caller. */
fun interface BearerTokenSource {
    fun current(): String?
}

/**
 * Invitations to the client portal, which identity-service makes, mails and lets the invited person accept. It gets the
 * access's id and the address; only the invitation's id comes back, never the code.
 */
fun interface PortalInvitations {
    fun invite(
        portalAccessId: UUID,
        email: String,
        bearerToken: String?,
    ): UUID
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
        const val PRACTICE = "firm.practice"

        /** On for a firm, a prospect becomes a client only once compliance-service approved an AML file of it. */
        const val AML_REQUIRED = "firm.aml_required"

        /** On for a firm, the CRM side of the client file: the lead pipeline, related people and the limit on pinned facts (AF39). */
        const val CRM = "firm.crm"

        /** On for a firm, "who may file for an entity" and the daily expiry sweep of powers of attorney and KEP certificates (AF33). */
        const val AUTHORITIES = "firm.authorities"

        /** On for a firm, online acceptance of proposals in the portal, reminders until signed, expiry and the yearly renewal sweep (AF32). */
        const val PROPOSALS = "firm.proposals"

        /** On for a firm, a client group that becomes former loses every portal access at once (AF28). */
        const val DATA_PROTECTION = "firm.data_protection"

        /** On for a firm, its portal shows the firm's display name, logo and accent colour (AF27). */
        const val PORTAL_BRANDING = "firm.portal_branding"
    }
}
