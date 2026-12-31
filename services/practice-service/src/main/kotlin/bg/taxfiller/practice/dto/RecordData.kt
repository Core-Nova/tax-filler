package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// The `*Data` schemas of contracts/openapi/practice.yaml: a create's body, an edit after the merge patch, and `data`
// in every response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a parse error.
// Member ids are account ids (token `sub`, identity `MemberData.userId`), the id the access checks use.

/** A period code: `2026` (year), `2026-Q1` (quarter) or `2026-03` (month). */
const val PERIOD_PATTERN = "^[0-9]{4}(-Q[1-4]|-(0[1-9]|1[0-2]))?$"

/**
 * Where a client or lead came from (a fixed list; the detail goes in `referralNote`). AF56: `self_signup` marks a person
 * who signed up on the firm's public page.
 */
const val REFERRAL_SOURCES = "client|partner|accountant|web|event|advertising|other|self_signup"

/** `ClientGroupData`. `leadId` and `restricted` mirror the assignment; `handoverDate` is set by offboarding. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ClientGroupData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "person|company|family") val kind: String? = null,
    @field:Min(1900) @field:Max(2100) val since: Int? = null,
    val leadId: UUID? = null,
    @field:Size(max = 300) val riskNote: String? = null,
    @field:Pattern(regexp = REFERRAL_SOURCES) val referralSource: String? = null,
    @field:Size(max = 200) val referralNote: String? = null,
    val handoverDate: LocalDate? = null,
    val restricted: Boolean? = null,
)

/** `EntityData`: a company or person in a client group. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class EntityData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotBlank @field:Size(max = 160) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "company|sole_trader|person|association") val entityKind: String? = null,
    @field:Size(max = 20) val registerId: String? = null,
    val vatRegistered: Boolean? = null,
    @field:Pattern(regexp = "^[0-9]{2}-[0-9]{2}$") val yearEnd: String? = null,
    /**
     * AF41: the size category (Accounting Act art. 19) a person entered; nothing computes it here. [sizeClassAsOf] is the
     * balance-sheet date it was determined for: required with a class, never in the future (checked by `EntityRules`).
     */
    @field:Pattern(regexp = SIZE_CLASSES) val sizeClass: String? = null,
    val sizeClassAsOf: LocalDate? = null,
    /** TX04: how many people it employs, entered by a person; absent: not known. Decides which services are suggested. */
    @field:Min(0) @field:Max(100000) val employees: Int? = null,
)

/** AF41: the size categories of an entity, the values document-service's SAF-T readiness check takes. */
const val SIZE_CLASSES = "micro|small|medium|large"

/** One role of a contact: for one entity, or the whole client group when [entityId] is null. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ContactRole(
    val entityId: UUID? = null,
    @field:NotNull @field:Pattern(
        regexp = "owner|director|manager|accountant_contact|payroll|billing|approver|other",
    ) val role: String? = null,
)

/** `ContactData`: a person the firm talks to. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ContactData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:Email @field:Size(max = 254) val email: String? = null,
    @field:Size(max = 30) val phone: String? = null,
    @field:Pattern(regexp = "bg|en") val language: String? = null,
    @field:NotNull @field:Size(max = 20) @field:Valid val roles: List<ContactRole>? = null,
    /** AF56 (flag `portal.self_signup`): the contact's last decision on the firm's news; set by the server on read. */
    val newsConsent: NewsConsentData? = null,
)

/** The contact's last decision on the firm's news (AF56): `given` or `withdrawn`, the text version and when. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class NewsConsentData(
    val decision: String? = null,
    val textVersion: String? = null,
    val decidedAt: Instant? = null,
)

/** `FactData`: a pinned fact. `pinnedBy` is the member who pinned it, set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FactData(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:NotBlank @field:Size(max = 300) val text: String? = null,
    val pinnedBy: UUID? = null,
)

/** `AssignmentData`: lead, backup and team of a client group, and whether only they may see it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AssignmentData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val leadId: UUID? = null,
    val backupId: UUID? = null,
    @field:Size(max = 50) val teamIds: List<UUID>? = null,
    val restricted: Boolean? = null,
)

/** `Money`: a decimal amount as a string and its currency (the currency of the period's year, `currency-since`, CY06). */
data class MoneyData(
    @field:NotNull @field:Pattern(regexp = "^-?[0-9]+(\\.[0-9]{1,2})?$") val amount: String? = null,
    @field:NotNull @field:Pattern(regexp = "BGN|EUR") val currency: String? = null,
)

/** `ServiceData`: a service of the firm's catalogue; [key] names it in engagements and proposal lines. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ServiceData(
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_]{1,39}$") val key: String? = null,
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:Pattern(regexp = "none|monthly|quarterly|yearly") val recurrence: String? = null,
    @field:Valid val defaultFee: MoneyData? = null,
    @field:Size(max = 500) val description: String? = null,
)

/** `EngagementData`: entity x service x period x fee. `proposalId` is the signed proposal that made it, set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class EngagementData(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_]{1,39}$") val serviceKey: String? = null,
    @field:NotNull val from: LocalDate? = null,
    val to: LocalDate? = null,
    @field:NotNull @field:Valid val fee: MoneyData? = null,
    @field:Pattern(regexp = FEE_UNITS) val feeUnit: String? = null,
    val proposalId: UUID? = null,
    /** AF59: the period the work is for (a tax year for a personal return); absent: the period of [from]. */
    @field:Pattern(regexp = PERIOD_PATTERN) val period: String? = null,
    /** TX04: the terms beside [fee] for the wider units, checked by `FeeTermsRules`. */
    @field:Valid val minimumFee: MoneyData? = null,
    @field:Pattern(regexp = PERCENT_PATTERN) val percent: String? = null,
    @field:Size(max = 120) val percentOf: String? = null,
    @field:Size(max = 10) @field:Valid val documentBands: List<DocumentBandData>? = null,
)

/** One line of a proposal: a service for an entity (or the proposal's entity) from a date, at a fee. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalLineData(
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_]{1,39}$") val serviceKey: String? = null,
    val entityId: UUID? = null,
    val from: LocalDate? = null,
    @field:NotNull @field:Valid val fee: MoneyData? = null,
    /** AF32: the end of the term (the engagement's `to`); a yearly renewal is proposed before it. */
    val to: LocalDate? = null,
    /** AF32: the fee of the engagement a renewal line continues, shown next to [fee]. */
    @field:Valid val previousFee: MoneyData? = null,
    /** AF32: the engagement a renewal line continues (set by the renewal sweep). */
    val engagementId: UUID? = null,
    /** AF59: the period the work is for when not the period of [from] (the tax year of a personal return). */
    @field:Pattern(regexp = PERIOD_PATTERN) val period: String? = null,
    /** TX04: the unit of [fee]; absent: after the service's recurrence. The terms beside it are the engagement's. */
    @field:Pattern(regexp = FEE_UNITS) val feeUnit: String? = null,
    @field:Valid val minimumFee: MoneyData? = null,
    @field:Pattern(regexp = PERCENT_PATTERN) val percent: String? = null,
    @field:Size(max = 120) val percentOf: String? = null,
    @field:Size(max = 10) @field:Valid val documentBands: List<DocumentBandData>? = null,
)

/**
 * `ProposalData`: a proposal and engagement letter. `total` (the lines' sum when they share a currency), `sentAt`,
 * `signedAt` and `documentId` are set by the server.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalData(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:NotBlank @field:Size(max = 160) val title: String? = null,
    val recipientId: UUID? = null,
    val validUntil: LocalDate? = null,
    @field:NotNull @field:Size(max = 50) @field:Valid val lines: List<ProposalLineData>? = null,
    val total: MoneyData? = null,
    val sentAt: Instant? = null,
    val signedAt: Instant? = null,
    val documentId: UUID? = null,
    /** AF32 (flag `firm.proposals`): the engagement letter's text, from the firm's template; frozen with [contentHash] when sent. */
    @field:Size(max = 8000) val letter: String? = null,
    /** AF32: `new` (default) or `renewal` (made by the renewal sweep). */
    @field:Pattern(regexp = "new|renewal") val kind: String? = null,
    /** AF32: SHA-256 (hex) of what the client signs, set when sent; the acceptance must quote it. */
    val contentHash: String? = null,
    val viewedAt: Instant? = null,
    val declineReason: String? = null,
    /** V44, set by the server: the consumer information it was sent with (a private person), and when the person withdrew. */
    val consumerInformationId: UUID? = null,
    val consumerWithdrawnAt: Instant? = null,
)

/** `PoaData`: a power of attorney of an entity, with its dates and the scanned original in document-service. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PoaData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "general|tax_authority|social_security|vat") val scope: String? = null,
    val signedOn: LocalDate? = null,
    val expiresOn: LocalDate? = null,
    val registeredOn: LocalDate? = null,
    val documentId: UUID? = null,
    /** AF33: who holds the power: `member` (with [holderId], an active member's account id) or `firm` (the default). */
    @field:Pattern(regexp = "member|firm") val holderKind: String? = null,
    val holderId: UUID? = null,
    /** AF33: what it covers, from `filing`, `eservices`, `representation`; none listed: it permits no filing. */
    @field:Size(max = 3) val capabilities: List<String>? = null,
    /** AF59: the proposal it was drafted with (the individual proposal), set by the server; the notice to sign links it. */
    val proposalId: UUID? = null,
    /** V45: the full name of the member who holds it, for the text the client reads; only with [holderKind] member. */
    @field:Size(max = 120) @field:Pattern(regexp = ONE_LINE) val holderName: String? = null,
    /** V45, set by the server: when the client approved the full text online, withdrew the power, and when it was prepared again. */
    val approvedAt: Instant? = null,
    val withdrawnAt: Instant? = null,
    val preparedAt: Instant? = null,
)

/** `KepData`: a KEP certificate of a member (account id) or a contact, with its expiry. `holderKind` defaults to member. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class KepData(
    @field:NotNull val holderId: UUID? = null,
    @field:Pattern(regexp = "member|contact") val holderKind: String? = null,
    @field:Size(max = 80) val provider: String? = null,
    @field:NotNull val expiresOn: LocalDate? = null,
    /** AF33: the issuer from the list `b_trust`, `infonotary`, `evrotrust`, `stampit`, `other` [verify]. */
    @field:Pattern(regexp = "b_trust|infonotary|evrotrust|stampit|other") val issuer: String? = null,
    /** AF33: the certificate's serial number or fingerprint (hex), to tell certificates apart; never a key or a PIN. */
    @field:Pattern(regexp = "^[0-9A-Fa-f: ]{8,100}$") val serial: String? = null,
)

/** One answer of an intake form: the question's key and a text, number, yes/no or empty answer (personal data). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class IntakeAnswerData(
    @field:NotBlank @field:Size(max = 80) val question: String? = null,
    val answer: Any? = null,
)

/** `IntakeFormData`: the form sent to a client and its answers. `sentAt` and `submittedAt` are set by its moves. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class IntakeFormData(
    @field:NotNull val clientId: UUID? = null,
    @field:Pattern(regexp = "^[a-z][a-z0-9_]{1,39}$") val templateKey: String? = null,
    val sentAt: Instant? = null,
    val submittedAt: Instant? = null,
    @field:Size(max = 200) @field:Valid val answers: List<IntakeAnswerData>? = null,
)

/**
 * `PortalAccessData`: a contact of a client group with access to the portal, the entities they may use (empty: all)
 * and their rights. `accountId` (set when they join), `invitationId` (the invitation sent last, until it is accepted)
 * and `invitedAt` are set by the server.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalAccessData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val contactId: UUID? = null,
    val accountId: UUID? = null,
    @field:Size(max = 50) val entityIds: List<UUID>? = null,
    @field:NotNull @field:Size(max = 4) val rights: List<String>? = null,
    val invitedAt: Instant? = null,
    val invitationId: UUID? = null,
    /** AF56: `invitation` (absent on older accesses) or `self_signup`, set by the server. */
    @field:Pattern(regexp = "invitation|self_signup") val origin: String? = null,
)

/** AF56: where a lead came from; `public_page` with the page version the person signed up on. Set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class LeadOriginData(
    @field:NotNull @field:Pattern(regexp = "public_page") val kind: String? = null,
    @field:Min(1) val pageVersion: Int? = null,
)

/**
 * `LeadData`: a prospect before it is a client group. `lostReason` and `clientId` are set by the lose and win moves; a
 * public-page sign-up (AF56) comes with its prospect client group already made (`clientId`) and `origin`.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class LeadData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "person|company|family") val kind: String? = null,
    @field:Size(max = 120) val contactName: String? = null,
    @field:Email @field:Size(max = 254) val email: String? = null,
    @field:Size(max = 30) val phone: String? = null,
    @field:Pattern(regexp = REFERRAL_SOURCES) val referralSource: String? = null,
    @field:Size(max = 200) val referralNote: String? = null,
    val ownerId: UUID? = null,
    val nextStepOn: LocalDate? = null,
    @field:Size(max = 200) val nextStep: String? = null,
    @field:Pattern(regexp = "price|competitor|no_response|not_a_fit|other") val lostReason: String? = null,
    val clientId: UUID? = null,
    /** AF56: set when the lead came from the firm's public page (with `referralSource` `self_signup`). */
    @field:Valid val origin: LeadOriginData? = null,
)

/**
 * `RelatedPersonData`: a link from a client group (or one of its contacts) to another client group or to a contact of
 * another group, with a relation. Exactly one of [relatedClientId] and [relatedContactId].
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RelatedPersonData(
    @field:NotNull val clientId: UUID? = null,
    val contactId: UUID? = null,
    val relatedClientId: UUID? = null,
    val relatedContactId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "spouse|parent|child|sibling|partner|shareholder|guardian|other") val relation: String? = null,
    @field:Size(max = 60) val label: String? = null,
)

/**
 * `PortalProposal` (AF32): a proposal as the client's portal contact reads it. [open] says the client may still accept or
 * decline (out for signature and valid today); [signerName] and [acceptedAt] exist once signed online.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalProposalData(
    val id: UUID,
    val clientId: UUID,
    val status: String,
    val title: String?,
    val letter: String?,
    val validUntil: LocalDate?,
    val lines: List<ProposalLineData>,
    val total: MoneyData?,
    val contentHash: String?,
    val sentAt: Instant?,
    val signedAt: Instant?,
    val declineReason: String?,
    val open: Boolean,
    val signerName: String?,
    val acceptedAt: Instant?,
    /** V44: only for a client group that is a private person. */
    val consumer: ConsumerBlockBody? = null,
)

/** `PortalProposalPage`: the proposals of one client group for the portal, newest first. */
data class PortalProposalPage(
    val items: List<PortalProposalData>,
)

/** `PortalEntity` (AF27, AF59): an entity of a client group as its portal contact reads it. */
data class PortalEntityData(
    val id: UUID,
    val clientId: UUID,
    val name: String,
    val kind: String,
)

/** `PortalEntityPage`: the entities of one client group the contact may use, oldest first. */
data class PortalEntityPage(
    val items: List<PortalEntityData>,
)

/** `FeeLetterLine` (AF36): what a fee change did to one line, with decimal amounts in the currency of the line's year. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FeeLetterLineData(
    val serviceKey: String,
    val entityId: String?,
    val periodFrom: LocalDate,
    val periodTo: LocalDate?,
    val previousFee: MoneyData,
    val newFee: MoneyData,
    val effectiveFrom: LocalDate,
)

/** `FeeLetter` (AF36): the notice that goes with a fee-changed proposal; read-only (`sent`) once the proposal is sent. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FeeLetterData(
    val id: UUID,
    val clientId: UUID,
    val proposalId: UUID,
    val status: String,
    val lines: List<FeeLetterLineData>,
    val createdAt: Instant,
    val sentAt: Instant?,
)

/** `FeeLetterPage`: the sent fee-change letters of one client group for the portal, newest first. */
data class FeeLetterPage(
    val items: List<FeeLetterData>,
)
