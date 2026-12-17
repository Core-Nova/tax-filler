package bg.taxfiller.filing.dto

import bg.taxfiller.filing.CaseResponse
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant

/** Body of `PUT /v1/cases/{id}/details`: the whole set; a missing or blank value clears the field. */
data class PutDetailsRequest(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    /** Computation inputs by key (`children.count`, `relief.*`, `advance.freelance`); counts as integers, amounts as decimals. */
    val details: Map<String, Any?>? = null,
    /** `BG` or `EU_EEA`. */
    val taxResidence: String? = null,
    /** The children of forms 2005 and 2006; when given, `children.count` and `children.disabled_count` follow from them. */
    val children: List<ChildDto>? = null,
    /** The spouse of Appendix 10 Part V (young-family relief). */
    val spouse: SpouseDto? = null,
    /** The address of the repaired home of Appendix 10 Part VIII т. 3. */
    val repairedHome: HomeAddressDto? = null,
)

/** The spouse (Appendix 10 Part V т. 3 and т. 6); `personalId` masked like the person's own number. */
data class SpouseDto(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val personalId: String? = null,
    /** `self`, `spouse` or `both`: who signed the mortgage contract. */
    val loanSignedBy: String? = null,
)

/** The address of the repaired home (Appendix 10 Part VIII т. 3.1 to 3.5). */
data class HomeAddressDto(
    val region: String? = null,
    val municipality: String? = null,
    val settlement: String? = null,
    val postcode: String? = null,
    val street: String? = null,
)

/** The other parent of a child (form 2005/2006 т. 7). */
data class OtherParentDto(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val personalId: String? = null,
)

/** The disability decision of a child (form 2006). */
data class DisabilityDecisionDto(
    val number: String? = null,
    val date: String? = null,
    val validUntil: String? = null,
)

/** One child as typed and as shown; `personalId` and the other parent's are masked like the person's own number. */
data class ChildDto(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val personalId: String? = null,
    val birthDate: String? = null,
    val residence: String? = null,
    val role: String? = null,
    val notInStateCare: Boolean? = null,
    val disabled: Boolean? = null,
    val disabilityDecision: DisabilityDecisionDto? = null,
    val otherParent: OtherParentDto? = null,
)

/** The fields of "Your details" as shown to the person. */
data class DetailsFields(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val egn: String?,
    val iban: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    val details: Map<String, String>,
    val taxResidence: String? = null,
    val children: List<ChildDto> = emptyList(),
    val spouse: SpouseDto? = null,
    val repairedHome: HomeAddressDto? = null,
)

/** A person on forms 2005 and 2006: names, personal number (masked for a delegate) and its kind (`EGN` or `LNCH`, form code 1 or 3). */
data class DeclaredPersonDto(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val personalId: String?,
    val personalIdKind: String?,
)

/** One child of the declarations, with the other parent as a declared person. */
data class DeclaredChildDto(
    val person: DeclaredPersonDto,
    val birthDate: String?,
    val residence: String?,
    val role: String?,
    val notInStateCare: Boolean?,
    val disabled: Boolean,
    val disabilityDecision: DisabilityDecisionDto?,
    val otherParent: DeclaredPersonDto?,
)

/** `GET /v1/cases/{id}/details/children`: what forms 2005 and 2006 need, at the case version named. */
data class ChildrenDeclarationResponse(
    val caseVersion: Int,
    /** True when the personal numbers are whole (the owner in person); false: masked to their last four characters. */
    val whole: Boolean,
    val declarant: DeclaredPersonDto,
    val taxResidence: String?,
    val children: List<DeclaredChildDto>,
)

data class DetailsResponse(
    val case: CaseResponse,
    /** What is stored; the personal number is masked to its last four digits unless the owner asked for `reveal=egn`. */
    val stored: DetailsFields,
    /** From confirmed documents, only while nothing is stored; null otherwise. Not stored until the person saves. */
    val suggested: DetailsFields?,
)

data class ComputationResponse(
    val caseVersion: Int,
    val rulePackVersion: String,
    /** SHA-256 of the rule pack files (PV17); null for a result stored before it was kept. */
    val rulePackChecksum: String?,
    val computedAt: Instant,
    /** tax-engine's `Computation` unchanged (contracts/computation/README.md). */
    val computation: JsonNode,
    /** The version the case is pinned to (CY09); null for an older case not pinned yet. */
    val pinnedPackVersion: String? = null,
    /** `pack_version_not_served` when [rulePackVersion] is not the pinned version (CY09); null otherwise. */
    val packNotice: String? = null,
)

data class MissingEntryDto(
    /** `QUESTION`, `DOCUMENT` or `DETAIL`. */
    val kind: String,
    val key: String,
    /** `{ bg, en }`. */
    val reason: JsonNode,
    val refs: List<String>,
)

data class MissingResponse(
    val case: CaseResponse,
    val currency: String,
    val missing: List<MissingEntryDto>,
)
