package bg.taxfiller.practice.dto

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/**
 * `FirmPublicPage` (AF56): a firm's public page as its members set it. Texts per language (`bg`, `en`, at most 2000
 * characters each); member ids are account ids. `version` 0: nothing set yet.
 */
data class FirmPublicPageBody(
    val enabled: Boolean,
    val slug: String?,
    val intro: Map<String, String>,
    val howItWorks: Map<String, String>,
    val serviceIds: List<UUID>,
    val leadOwnerId: UUID?,
    val notifyMemberIds: List<UUID>,
    val poaWithProposal: Boolean,
    val version: Int,
    val updatedAt: Instant?,
    val privacyUrl: String?,
    val privacyText: Map<String, String>,
    /** V47: open and nothing [missing], so the public can read it. */
    val served: Boolean,
    val missing: List<String>,
)

/** `FirmPublicPageUpdate`: the whole page; absent lists and texts are empty, absent switches off. */
data class FirmPublicPageUpdateRequest(
    @field:NotNull val enabled: Boolean? = null,
    @field:Size(min = 3, max = 48) @field:Pattern(regexp = "^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$") val slug: String? = null,
    @field:Size(max = 2) val intro: Map<String, String>? = null,
    @field:Size(max = 2) val howItWorks: Map<String, String>? = null,
    @field:Size(max = 20) val serviceIds: List<UUID>? = null,
    val leadOwnerId: UUID? = null,
    @field:Size(max = 20) val notifyMemberIds: List<UUID>? = null,
    val poaWithProposal: Boolean? = null,
    @field:Size(max = 500) val privacyUrl: String? = null,
    @field:Size(max = 2) val privacyText: Map<String, String>? = null,
)

/** `PublicFirmService`: a live service of the page with its default fee (`feeFrom`, all taxes included; [vatRate] the VAT in it). */
data class PublicFirmServiceBody(
    val key: String,
    val name: String,
    val description: String?,
    val recurrence: String?,
    val feeFrom: MoneyData?,
    val vatRate: String?,
)

/**
 * `PublicFirmPage`: what anyone may read at the page's address. `name`, `accent` and `logoUrl` come from the firm's
 * portal branding (null when it has none or has branding off); `logoUrl` is the tokenless branding read that carries the logo.
 */
data class PublicFirmPageBody(
    val firmId: UUID,
    val name: String?,
    val logoUrl: String?,
    val accent: String?,
    val intro: Map<String, String>,
    val howItWorks: Map<String, String>,
    val services: List<PublicFirmServiceBody>,
    val signUpOpen: Boolean,
    val pageVersion: Int,
    val trader: ConsumerTraderBody,
    val privacyUrl: String?,
    val privacyText: Map<String, String>,
)

/** `IndividualProposalRequest` (AF62): the tax year the proposal is for. */
data class IndividualProposalRequest(
    @field:NotNull @field:Min(2000) @field:Max(2100) val year: Int? = null,
)

/**
 * `NewsConsent` (AF56): the portal contact's last decision on the firm's news, the version of the text it applied to and
 * when; all null when she never decided.
 */
data class NewsConsentBody(
    val decision: String?,
    val textVersion: String?,
    val decidedAt: Instant?,
)

/** `NewsConsentRequest` (AF56): she withdraws her consent to the firm's news, or gives it again. */
data class NewsConsentRequest(
    @field:NotNull @field:Pattern(regexp = "given|withdrawn") val decision: String? = null,
)

/** `PublicFirmSlug` (AF56): the address of a firm's open public page, and nothing else. */
data class PublicFirmSlugBody(
    val slug: String,
)
