package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.model.MissingEntry
import bg.taxfiller.filing.model.MissingResult
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * What is still needed before the return can be finished: the engine's list, the taxpayer's own details, and stored details
 * to correct ([StoredDetailsCheck]).
 */
@Service
class MissingService(
    private val access: CaseAccessService,
    private val builder: CaseInputBuilder,
    private val engine: EngineClient,
    private val computations: ComputationService,
    private val details: StoredDetailsCheck,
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
                engine.missing(case.jurisdiction, builder.build(case), bearerToken)
            } catch (_: EngineUnavailableException) {
                throw engineUnavailable()
            }
        val stored = details.find(case)
        val own = missingDetails(stored, refund) + details.problems(case, stored).map(::entryOf)
        val currency = fromEngine["currency"]?.asText() ?: case.currency
        return MissingResult(case, currency, entries(fromEngine) + own)
    }

    /** The stored details of [case] that have to be corrected first; empty for a filed return. */
    fun toCorrect(case: TaxCase): List<FieldProblem> = details.problems(case)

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
        stored: TaxpayerDetails?,
        refund: Boolean,
    ): List<MissingEntry> =
        listOfNotNull(
            DETAIL_NAME.takeIf { stored?.firstName == null || stored.lastName == null },
            DETAIL_EGN.takeIf { stored?.egn == null },
            DETAIL_ADDRESS.takeIf { stored?.address == null },
            DETAIL_IBAN.takeIf { refund && stored?.iban == null },
        ).map { MissingEntry("DETAIL", it.key, json.valueToTree(it.text.byLanguage), emptyList()) }

    /** A stored detail that is not valid any more: its path as the key, its code as the ref `problem:<code>`. */
    private fun entryOf(problem: FieldProblem) =
        MissingEntry("DETAIL", problem.field, json.valueToTree(TO_CORRECT.byLanguage), listOf(MissingEntry.PROBLEM_REF + problem.code))

    private fun JsonNode?.orEmpty(): Iterable<JsonNode> = this?.toList() ?: emptyList()

    /** A missing detail and its text, a [LocalText] as every reason of `/missing` (CY19). */
    private data class DetailText(
        val key: String,
        val text: LocalText,
    )

    /**
     * The texts of the details filing-service checks itself. Known gap: they are the Bulgarian details shape and
     * wording (jurisdictions/README.md, "Adding a country: known gaps", 9); they belong in the pack's messages.
     */
    private companion object {
        val DETAIL_NAME = DetailText("name", LocalText.of("bg" to "Въведи имената си", "en" to "Enter your name"))
        val DETAIL_EGN =
            DetailText("egn", LocalText.of("bg" to "Въведи ЕГН или ЛНЧ", "en" to "Enter your personal number (EGN or LNCh)"))
        val DETAIL_ADDRESS = DetailText("address", LocalText.of("bg" to "Въведи адреса си", "en" to "Enter your address"))
        val DETAIL_IBAN =
            DetailText("iban", LocalText.of("bg" to "Въведи IBAN за връщането на данъка", "en" to "Enter an IBAN for the tax refund"))
        val TO_CORRECT =
            LocalText.of(
                "bg" to "Провери децата в данните си: по дата на раждане за едно от тях облекчението не се полага за тази година",
                "en" to "Check the children in your details: by the birth date, one of them gives no relief for this year",
            )
    }
}
