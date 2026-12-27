package bg.taxfiller.work.mapper

import bg.taxfiller.catalogue.CatalogueText
import bg.taxfiller.catalogue.RegistrationCatalogueData
import bg.taxfiller.catalogue.RegistrationFee
import bg.taxfiller.catalogue.RegistrationTerm
import bg.taxfiller.catalogue.RegistrationType
import bg.taxfiller.work.dto.LocalisedText
import bg.taxfiller.work.dto.MoneyData
import bg.taxfiller.work.dto.RegistrationFeeDto
import bg.taxfiller.work.dto.RegistrationFollowUpDto
import bg.taxfiller.work.dto.RegistrationTermDto
import bg.taxfiller.work.dto.RegistrationTypeDocument
import bg.taxfiller.work.dto.RegistrationTypeDto
import bg.taxfiller.work.dto.RegistrationTypesResponse
import java.math.BigDecimal

/** The country's registrations and certificates as `GET /v1/registration-types` answers them (TX14). */
class RegistrationTypeMapper {
    fun types(data: RegistrationCatalogueData): RegistrationTypesResponse =
        RegistrationTypesResponse(data.country, data.version, data.verify, data.types.map { type(data, it) })

    private fun type(
        data: RegistrationCatalogueData,
        type: RegistrationType,
    ): RegistrationTypeDto =
        RegistrationTypeDto(
            key = type.key,
            group = type.group,
            name = text(type.name),
            authority = type.authority,
            form = type.form,
            serviceKey = type.serviceKey,
            newEntity = type.newEntity,
            event = text(type.event),
            term = type.term?.let(::term),
            fee = type.fee?.let { fee(it, data.currency) },
            answerDays = type.answerDays,
            note = type.note?.let(::text),
            checks = type.checks.map(::text),
            documents = type.documents.map { RegistrationTypeDocument(text(it.name), it.type, it.notarised, it.optional) },
            followUps =
                type.followUps.map { key ->
                    val followUp = data.followUps.getValue(key)
                    RegistrationFollowUpDto(key, text(followUp.name), followUp.serviceKey ?: type.serviceKey, followUp.term?.let(::term))
                },
        )

    private fun text(text: CatalogueText) = LocalisedText(text.bg, text.en)

    private fun term(term: RegistrationTerm) = RegistrationTermDto(term.rule, term.days, term.months, term.law, term.verify)

    private fun fee(
        fee: RegistrationFee,
        currency: String,
    ) = RegistrationFeeDto(money(fee.paper, currency), money(fee.electronic, currency), fee.verify)

    private fun money(
        amount: BigDecimal,
        currency: String,
    ) = MoneyData(amount.toPlainString(), currency)
}
