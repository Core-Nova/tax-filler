package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdiction.DetailSources
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.PrintRequest
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import java.time.Instant

/**
 * Synthetic returns and details for the printer tests (moved from submission-service's SampleData in CY15): no real
 * people, no real amounts; the personal numbers are made up (all zeros but the last digits, or a valid check digit on a
 * date no fixture person has).
 */
object PrintSamples {
    /** A recognisable value and label (submission-service's log tests look for them). */
    const val SECRET_VALUE = "7391.42"
    const val SECRET_LABEL = "Тайна сума"

    /** A synthetic ЕГН with a valid check digit (born 15.01.1990); it is made up, not a person's number. */
    const val SPOUSE_EGN = "9001150001" // test-quality: synthetic made up, belongs to no person
    const val DECLARANT_ID = "0000000011"
    const val FIRST_CHILD_ID = "0000000022"
    const val SECOND_CHILD_ID = "0000000033"
    const val OTHER_PARENT_ID = "0000000044"

    private val json = ObjectMapper()
    private val mapType = object : TypeReference<Map<String, Any?>>() {}

    /** Parses a JSON object into the plain maps a [PrintRequest] carries. */
    fun map(text: String): Map<String, Any?> = json.readValue(text, mapType)

    fun row(
        code: String,
        bg: String,
        en: String,
        value: String,
    ): String = """{"code":"$code","label":{"bg":"$bg","en":"$en"},"value":"$value","refs":["income:inc-1"]}"""

    fun attachment(
        id: String,
        row: String,
    ) = """{"id":"$id","partIIIRow":"$row","title":{"bg":"Образец $id","en":"Form $id"}}"""

    /** The computation as JSON: [extraRows] more rows of appendix 3; [extra] raw JSON for attachments, reliefs, appendices and rows. */
    fun computation(
        extraRows: Int = 0,
        verify: String = "[]",
        selfInsured: Boolean = false,
        extra: Map<String, String> = emptyMap(),
    ): String {
        val rows =
            mutableListOf(
                row("main.IV.total_base", "Обща годишна данъчна основа", "Total annual tax base", "12345.50"),
                row("main.IV.tax_due", "Дължим данък", "Tax due", SECRET_VALUE),
                row("main.IV.to_refund", "$SECRET_LABEL за възстановяване", "Amount to refund", "412.50"),
                row("app1.employer[1].taxable_income", "Облагаем доход от работодател 1", "Taxable income, employer 1", "18000.00"),
                row("app1.total.taxable_income", "Общо по приложение 1", "Appendix 1 total", "-1234567.89"),
            )
        for (i in 1..extraRows) rows += row("app3.income[$i].gross", "Приход от свободна професия $i", "Freelance income $i", "$i.00")
        extra["rows"]?.let { rows += it }
        return """{"taxYear":2026,"currency":"EUR","packVersion":"2026.0.4","formRows":[${rows.joinToString(",")}],
               "appendices":${extra["appendices"] ?: """["1","3"]"""},"partI":{"selfInsured":$selfInsured},
               "attachments":${extra["attachments"] ?: "[]"},"reliefs":${extra["reliefs"] ?: "[]"},"issues":[],"verify":$verify}"""
    }

    const val CHILDREN_RELIEF = """[{"key":"children","allowed":"6135.50"},{"key":"children_disabled","allowed":"3067.75"}]"""

    /** Forms 2005 and 2006 attached, with the children reliefs. */
    fun bothForms(): String =
        computation(
            extra = mapOf("attachments" to "[${attachment("2005", "15")},${attachment("2006", "16")}]", "reliefs" to CHILDREN_RELIEF),
        )

    /** Appendix 10 with the young-family and the home repair relief claimed: what makes the parties blocks print. */
    fun appendix10(): String =
        computation(
            extra =
                mapOf(
                    "appendices" to """["1","3","10"]""",
                    "rows" to
                        row("app10.mortgage_interest.allowed", "Част V, т. 8: облекчение за млади семейства", "Part V item 8", "1500.00") +
                        "," + row("app10.home_repair.allowed", "Част VIII, т. 9: облекчение за ремонт", "Part VIII item 9", "3000.00"),
                    "reliefs" to
                        """[{"key":"mortgage_interest","claimed":"1500.00","allowed":"1500.00"},""" +
                        """{"key":"home_repair","claimed":"3000.00","allowed":"3000.00"}]""",
                ),
        )

    /** The stored snapshot around [computation] (JSON), as submission-service keeps it. */
    fun snapshot(
        computation: String = computation(),
        taxYear: Int = 2026,
        currency: String = "EUR",
        corrective: Boolean = false,
    ): Map<String, Any?> {
        val flag = if (corrective) ""","corrective":true""" else ""
        return map("""{"taxYear":$taxYear,"currency":"$currency","computation":$computation$flag}""")
    }

    /** A request as submission-service makes it for its fixed synthetic preparation. */
    fun request(
        snapshot: Map<String, Any?> = snapshot(),
        details: Map<String, Map<String, Any?>> = emptyMap(),
        taxYear: Int = 2026,
        currency: String = "EUR",
    ): PrintRequest =
        PrintRequest(
            jurisdiction = JurisdictionKey.of("BG", taxYear),
            documentId = "00000000-0000-4000-8000-000000000001",
            caseVersion = 3,
            packVersion = "2026.0.4",
            currency = currency,
            createdAt = Instant.parse("2026-11-17T06:30:00Z"),
            snapshotSha256 = "0".repeat(64),
            snapshot = snapshot,
            details = details,
            creator = "taxfiller submission-service",
        )

    private fun person(
        first: String,
        middle: String,
        last: String,
        id: String,
        masked: Boolean,
    ): String {
        val shown = if (masked) "******" + id.takeLast(4) else id
        return """{"firstName":"$first","middleName":"$middle","lastName":"$last","personalId":"$shown","personalIdKind":"EGN"}"""
    }

    /** filing-service's answer to `GET /v1/cases/{id}/details/children` for the synthetic family. */
    fun children(
        caseVersion: Int = 3,
        masked: Boolean = false,
    ): Map<String, Any?> {
        val other = person("Друга", "Примерна", "Образцова", OTHER_PARENT_ID, masked)
        val first = person("Дете", "Тестово", "Образцово", FIRST_CHILD_ID, masked)
        val second = person("Детенце", "Тестово", "Образцово", SECOND_CHILD_ID, masked)
        return map(
            """{"caseVersion":$caseVersion,"whole":${!masked},"declarant":${person("Тест", "Примеров", "Образцов", DECLARANT_ID, masked)},
              "taxResidence":"BG","children":[
              {"person":$first,"birthDate":"2018-03-04","residence":"BG","role":"parent","notInStateCare":true,"disabled":false,
               "otherParent":$other},
              {"person":$second,"birthDate":"2020-07-08","residence":"EU_EEA","role":"parent","notInStateCare":true,"disabled":true,
               "disabilityDecision":{"number":"ТЕЛК-0042","date":"2024-02-01","validUntil":null},"otherParent":$other}]}""",
        )
    }

    /** filing-service's answer to `GET /v1/cases/{id}/details` with the spouse and the repaired home. */
    fun caseDetails(
        caseVersion: Int = 3,
        masked: Boolean = false,
    ): Map<String, Any?> {
        val id = if (masked) "******" + SPOUSE_EGN.takeLast(4) else SPOUSE_EGN
        return map(
            """{"case":{"version":$caseVersion},"stored":{"details":{},
              "spouse":{"firstName":"Мария","middleName":"Тестова","lastName":"Примерова","personalId":"$id","loanSignedBy":"both"},
              "repairedHome":{"region":"Тестова област","municipality":"Тестова община","settlement":"Тестоград","postcode":"9999",
                              "street":"ул. Пробна 7"}}}""",
        )
    }

    fun withChildren(body: Map<String, Any?>) = mapOf(DetailSources.CHILDREN to body)

    fun withCaseDetails(body: Map<String, Any?>) = mapOf(DetailSources.CASE_DETAILS to body)

    /** The text of each page, as PDFBox extracts it, with line ends normalised to `\n`. */
    fun pages(pdf: ByteArray): List<String> =
        Loader.loadPDF(pdf).use { doc ->
            (1..doc.numberOfPages).map { page ->
                PDFTextStripper()
                    .apply {
                        startPage = page
                        endPage = page
                    }.getText(doc)
                    .replace("\r\n", "\n")
            }
        }
}
