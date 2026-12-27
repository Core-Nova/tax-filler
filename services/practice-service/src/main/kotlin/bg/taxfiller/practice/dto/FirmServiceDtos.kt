package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.util.UUID

/** The units a fee is in; the last four come with TX04 (flag `firm.service_catalogue`). */
const val FEE_UNITS = "per_period|one_off|per_hour|per_document_band|per_employee|per_return|percentage"

/** A percentage as a decimal string, two decimals at most; the rules check it is above 0 and at most 100. */
const val PERCENT_PATTERN = "^[0-9]{1,3}(\\.[0-9]{1,2})?$"

/** One band of a fee per number of documents: up to [upTo] documents in the period (left out in the last: no limit). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DocumentBandData(
    @field:Min(1) val upTo: Int? = null,
    @field:NotNull @field:Valid val fee: MoneyData? = null,
)

/** A text in both languages, as the catalogue holds it. */
data class LocalisedText(
    val bg: String,
    val en: String,
)

/** The firm's own service made from a catalogue service (or with the same key). */
data class FirmServiceRef(
    val id: UUID,
    val status: String,
)

/** One group of the catalogue with the number of services in it that match the filter. */
data class CatalogueGroupDto(
    val key: String,
    val name: LocalisedText,
    val count: Int,
)

/** A catalogue service in the list; [firmService] is there when the firm has the key already. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CatalogueServiceDto(
    val key: String,
    val name: LocalisedText,
    val group: String,
    val description: LocalisedText,
    val buyers: List<String>,
    val recurrence: String,
    val stepCount: Int,
    val documentCount: Int,
    val verify: Boolean,
    val firmService: FirmServiceRef? = null,
)

/** The catalogue of the firm's country, filtered. */
data class ServiceCatalogueDto(
    val country: String,
    val version: Int,
    val verify: Boolean,
    val groups: List<CatalogueGroupDto>,
    val items: List<CatalogueServiceDto>,
)

/** A document type a service asks for. */
data class CatalogueDocumentDto(
    val type: String,
    val name: LocalisedText,
    val kind: String,
)

/** One catalogue service with everything a firm sees before it adds it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CatalogueServiceDetail(
    val service: CatalogueServiceDto,
    val steps: List<LocalisedText>,
    val documents: List<CatalogueDocumentDto>,
    val deadlines: List<String>,
    val dueRule: String? = null,
    val dueDays: Int,
    val leadDays: Int? = null,
    val preparedBy: String,
    val review: String,
    val clientApproves: Boolean,
    val records: List<String>,
    val verifyNote: LocalisedText? = null,
)

/** Body of `POST /v1/services/seed`: the chosen catalogue keys and the language of the names (default `bg`). */
data class ServiceSeedRequest(
    @field:NotEmpty @field:Size(max = 100) val keys: List<String>? = null,
    @field:Pattern(regexp = "bg|en") val language: String? = null,
)

/** A service made by a seed. */
data class SeededService(
    val id: UUID,
    val key: String,
)

/** Answer of `POST /v1/services/seed`: the services made and the keys the firm had already. */
data class ServiceSeedResult(
    val created: List<SeededService>,
    val skipped: List<String>,
)

/** A service proposed for one entity of a client, with the reason. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ServiceSuggestionDto(
    val serviceKey: String,
    val name: LocalisedText,
    val group: String,
    val recurrence: String,
    val entityId: UUID,
    val reason: LocalisedText,
    val firmService: FirmServiceRef? = null,
)

/** A fact of an entity nobody entered, which may add suggestions once known: `vatRegistered` or `employees`. */
data class MissingFact(
    val entityId: UUID,
    val fact: String,
)

/** Answer of `GET /v1/clients/{id}/service-suggestions`. */
data class ServiceSuggestions(
    val clientId: UUID,
    val items: List<ServiceSuggestionDto>,
    val missingFacts: List<MissingFact>,
)
