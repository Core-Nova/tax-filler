package bg.taxfiller.engine.dto

import com.fasterxml.jackson.annotation.JsonInclude

/**
 * Answer of `GET /v1/{country}/{year}/details` (CY10): the pack's details schema (`details.yaml`). `schemaVersion` is
 * the version sealed details documents record; `fields` keep the order of the file.
 */
data class PackDetailsResponse(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val schemaVersion: Int,
    val fields: List<DetailFieldItem>,
)

/**
 * One field of the details schema: a neutral `type` (text, name, identifier, date, email, phone, choice, boolean, count,
 * money, group, list) and the country's hooks (`identifier` kind, `validator`, `requiredWhen`); `dataCategory` marks a
 * category of personal data with its own rule (V35, `health`). Absent attributes are left out.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DetailFieldItem(
    val key: String,
    val type: String,
    val required: Boolean,
    val requiredWhen: String?,
    val identifier: String?,
    val validator: String?,
    val options: List<String>?,
    val pattern: String?,
    val maxLength: Int?,
    val maxItems: Int?,
    val sealed: Boolean,
    val fields: List<DetailFieldItem>?,
    val dataCategory: String? = null,
)
