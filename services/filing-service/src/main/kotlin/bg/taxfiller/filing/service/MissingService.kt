package bg.taxfiller.filing.service

import bg.taxfiller.filing.EngineClient
import bg.taxfiller.filing.EngineUnavailableException
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.model.MissingEntry
import bg.taxfiller.filing.model.MissingResult
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Service
import java.util.UUID

/** What is still needed before the return can be finished: the engine's list plus the taxpayer's own details. */
@Service
class MissingService(
    private val access: CaseAccessService,
    private val builder: CaseInputBuilder,
    private val engine: EngineClient,
    private val computations: ComputationService,
    private val details: TaxpayerDetailsRepository,
    private val json: ObjectMapper,
) {
    fun forCase(
        id: UUID,
        principal: Principal,
        bearerToken: String,
    ): MissingResult {
        val case = access.authorize(id, principal, Permission.CASE_READ)
        // the IBAN is needed only when the result is a refund, so the computation of this version comes first
        val actor = UUID.fromString(principal.auditActor)
        val store = !ReadOnlyCallers.isBreakGlass(principal) && !ReadOnlyCallers.isFrozen(case)
        val refund = computations.forCase(case, bearerToken, actor, store).isRefund
        val fromEngine =
            try {
                engine.missing(case.taxYear, builder.build(case), bearerToken)
            } catch (_: EngineUnavailableException) {
                throw engineUnavailable()
            }
        val own = missingDetails(details.find(case.id), refund)
        val currency = fromEngine["currency"]?.asText() ?: case.currency.name
        return MissingResult(case, currency, entries(fromEngine) + own)
    }

    private fun entries(fromEngine: JsonNode): List<MissingEntry> =
        fromEngine["missing"].orEmpty().map {
            MissingEntry(
                it["kind"].asText(),
                it["key"].asText(),
                it["reason"] ?: json.createObjectNode(),
                it["refs"].orEmpty().map { r ->
                    r.asText()
                },
            )
        }

    /** Name, personal number and address always; the IBAN only when the return ends in a refund. */
    private fun missingDetails(
        row: TaxpayerDetailsRow?,
        refund: Boolean,
    ): List<MissingEntry> =
        listOfNotNull(
            DETAIL_NAME.takeIf { row?.firstName == null || row.lastName == null },
            DETAIL_EGN.takeIf { row?.egn == null },
            DETAIL_ADDRESS.takeIf { row?.address == null },
            DETAIL_IBAN.takeIf { refund && row?.iban == null },
        ).map { MissingEntry("DETAIL", it.key, json.valueToTree(mapOf("bg" to it.bg, "en" to it.en)), emptyList()) }

    private fun JsonNode?.orEmpty(): Iterable<JsonNode> = this?.toList() ?: emptyList()

    private data class DetailText(
        val key: String,
        val bg: String,
        val en: String,
    )

    private companion object {
        val DETAIL_NAME = DetailText("name", "Въведете имената си", "Enter your name")
        val DETAIL_EGN = DetailText("egn", "Въведете ЕГН или ЛНЧ", "Enter your personal number (EGN or LNCh)")
        val DETAIL_ADDRESS = DetailText("address", "Въведете адреса си", "Enter your address")
        val DETAIL_IBAN = DetailText("iban", "Въведете IBAN за връщането на данъка", "Enter an IBAN for the tax refund")
    }
}
