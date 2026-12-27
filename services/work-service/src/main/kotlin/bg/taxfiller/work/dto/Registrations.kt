package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

/**
 * `RegistrationData` (TX14): a registration or certificate of a client. Form, authority, [due], [fee], the dates and numbers of the
 * moves and [followUps] are set by the server.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationData(
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_]{1,39}$") val kind: String? = null,
    @field:Size(min = 1, max = 200) val title: String? = null,
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    val assigneeId: UUID? = null,
    val jobId: UUID? = null,
    val eventDate: LocalDate? = null,
    @field:Pattern(regexp = "electronic|paper") val channel: String? = null,
    @field:Valid @field:Size(max = 50) val documents: List<RegistrationDocumentLine>? = null,
    @field:Size(max = 2000) val note: String? = null,
    val form: String? = null,
    val authority: String? = null,
    val due: LocalDate? = null,
    @field:Valid val fee: MoneyData? = null,
    val feeVerify: Boolean? = null,
    val signedOn: LocalDate? = null,
    val incomingNumber: String? = null,
    val filedOn: LocalDate? = null,
    val expectedOn: LocalDate? = null,
    val instructionsDue: LocalDate? = null,
    val enteredOn: LocalDate? = null,
    val entryNumber: String? = null,
    val refusedOn: LocalDate? = null,
    val followUps: List<RegistrationFollowUpJob>? = null,
)

/** A document of the application: [receivedOn] and [documentId] (the firm file) once it is there. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationDocumentLine(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:Pattern(regexp = "^[a-z][a-z0-9_]{0,59}$") val docType: String? = null,
    val notarised: Boolean? = null,
    val optional: Boolean? = null,
    val receivedOn: LocalDate? = null,
    val documentId: UUID? = null,
)

/** The job a follow-up has. */
data class RegistrationFollowUpJob(
    val key: String,
    val jobId: UUID,
)

/** `GET /v1/registrations`. */
data class RegistrationListParams(
    val status: String? = null,
    val kind: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val assignee: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** Body of `POST /v1/registrations/{id}/follow-ups`, optional: which ones; all of the kind when none is named. */
data class FollowUpsRequest(
    @field:Size(max = 50) val keys: List<String>? = null,
)

/** `GET /v1/registration-types`. */
data class RegistrationTypesResponse(
    val country: String,
    val version: Int,
    val verify: Boolean,
    val types: List<RegistrationTypeDto>,
)

/** A text in Bulgarian and English. */
data class LocalisedText(
    val bg: String,
    val en: String,
)

/** One kind of registration or certificate as the country's data file has it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationTypeDto(
    val key: String,
    val group: String,
    val name: LocalisedText,
    val authority: String,
    val form: String?,
    val serviceKey: String,
    val newEntity: Boolean,
    val event: LocalisedText,
    val term: RegistrationTermDto?,
    val fee: RegistrationFeeDto?,
    val answerDays: Int?,
    val note: LocalisedText?,
    val checks: List<LocalisedText>,
    val documents: List<RegistrationTypeDocument>,
    val followUps: List<RegistrationFollowUpDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationTermDto(
    val rule: String?,
    val days: Int?,
    val months: Int?,
    val law: String?,
    val verify: Boolean,
)

data class RegistrationFeeDto(
    val paper: MoneyData,
    val electronic: MoneyData,
    val verify: Boolean,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationTypeDocument(
    val name: LocalisedText,
    val docType: String?,
    val notarised: Boolean,
    val optional: Boolean,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class RegistrationFollowUpDto(
    val key: String,
    val name: LocalisedText,
    val serviceKey: String,
    val term: RegistrationTermDto?,
)
