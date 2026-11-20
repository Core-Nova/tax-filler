package bg.taxfiller.submission.render

import com.fasterxml.jackson.databind.JsonNode

/**
 * The attachments of Part III that are not appendices (`attachments` of the computation): the list in the header,
 * and one marked sheet for each declaration the person must sign, form 2005 (row 15, чл. 22в, ал. 8 ЗДДФЛ) and
 * form 2006 (row 16, чл. 22г, ал. 7 ЗДДФЛ).
 *
 * The sheet is not the official form. The snapshot holds the computation only: no name, personal number or date of
 * birth of any child, so those are blank lines the person fills. The sheet lists what to sign and attach, shows the
 * relief amount the return claims, and has the statement that the other parent does not claim the relief. Form 2004
 * (row 14.1) needs no sheet: its figures print as their own section of rows.
 */
object AttachmentPages {
    private const val FORM_2005 = "2005"
    private const val FORM_2006 = "2006"
    private const val BLANK = "............................"
    private const val BOX = "[   ]"
    private const val CHILD_BLOCKS = 2

    private class Sheet(
        val form: String,
        val reliefKey: String,
        val partIIIRow: String,
        val article: String,
        val conditionBg: String,
        val conditionEn: String,
    )

    private val sheets =
        listOf(
            Sheet(
                FORM_2005,
                "children",
                "15",
                "чл. 22в, ал. 8",
                "Детето отговаря на условията на чл. 22в ЗДДФЛ за годината.",
                "The child meets the conditions of Art. 22в for the year.",
            ),
            Sheet(
                FORM_2006,
                "children_disabled",
                "16",
                "чл. 22г, ал. 7",
                "Детето има степен на увреждане 50 на сто или повече, удостоверена с документ.",
                "The child has a disability degree of 50 percent or more, shown by a document.",
            ),
        )

    /** Lines for the header: every attachment with its Part III row. */
    fun writeList(
        writer: PdfPageWriter,
        computation: JsonNode?,
    ) {
        val items = computation?.get("attachments")?.toList().orEmpty()
        if (items.isEmpty()) return
        val line =
            items.joinToString("; ") {
                "ред ${it.path("partIIIRow").asText()} / row ${it.path("partIIIRow").asText()}: образец ${it.path("id").asText()}"
            }
        writer.meta("Други приложения (част III) / Other attachments (Part III): $line")
    }

    /** One sheet for each declaration that Part III lists; none when the return needs none. */
    fun write(
        writer: PdfPageWriter,
        computation: JsonNode?,
        currency: String,
    ) {
        val ids = computation?.get("attachments")?.map { it.path("id").asText() }.orEmpty()
        for (sheet in sheets.filter { it.form in ids }) {
            writer.pageBreak()
            writeSheet(writer, sheet, amount(computation, sheet.reliefKey, currency))
        }
    }

    private fun writeSheet(
        writer: PdfPageWriter,
        sheet: Sheet,
        amount: String?,
    ) {
        writer.title(
            "Приложение към декларацията, част III ред ${sheet.partIIIRow}: образец ${sheet.form} (${sheet.article} ЗДДФЛ)",
            "Attachment to the return, Part III row ${sheet.partIIIRow}: form ${sheet.form} (${sheet.article})",
        )
        writer.note(
            "ПОМОЩЕН ЛИСТ, НЕ Е ОФИЦИАЛНИЯТ ОБРАЗЕЦ. Той показва какво трябва да подпишете и приложите. / " +
                "HELPER SHEET, NOT THE OFFICIAL FORM. It lists what you must sign and attach.",
        )
        writer.section("Какво трябва да направите", "What you must do")
        writer.row("1. Вземете официалния образец ${sheet.form} от НАП.", "1. Get the official form ${sheet.form} from the NRA.", "")
        writer.row("2. Попълнете го за всяко дете и го подпишете.", "2. Fill it in for each child and sign it.", "")
        writer.row(
            "3. Приложете го към декларацията (ред ${sheet.partIIIRow}).",
            "3. Attach it to the return (row ${sheet.partIIIRow}).",
            "",
        )
        if (amount != null) writer.row("Облекчение, което декларацията заявява", "Relief the return claims", amount)
        writer.gap()
        writer.section("Данни за детето (попълва декларатора)", "Data of the child (you fill in)")
        writer.note(
            "Тези данни не са част от изчислението и не се съхраняват тук. Добавете блок за всяко следващо дете. / " +
                "These data are not part of the computation and are not kept here. Add a block for each further child.",
        )
        repeat(CHILD_BLOCKS) { i ->
            writer.row("Дете ${i + 1}: име и фамилия", "Child ${i + 1}: first and last name", BLANK)
            writer.row("ЕГН или ЛНЧ", "Personal number (EGN or LNCH)", BLANK)
            writer.row("Дата на раждане", "Date of birth", BLANK)
            if (sheet.form == FORM_2006) writer.row("Документ за увреждането: номер и дата", "Disability document: number and date", BLANK)
        }
        writer.gap()
        writer.section("Декларирани обстоятелства", "Statements you make")
        writer.row(sheet.conditionBg, sheet.conditionEn, BOX)
        writer.row(
            "Другият родител не ползва данъчното облекчение за това дете.",
            "The other parent does not claim the relief for this child.",
            BOX,
        )
        writer.gap()
        writer.row("Дата и подпис на декларатора", "Date and signature of the taxpayer", BLANK)
    }

    /** The allowed amount of the relief, formatted, or null when the computation does not list it. */
    private fun amount(
        computation: JsonNode?,
        key: String,
        currency: String,
    ): String? {
        val relief = computation?.get("reliefs")?.firstOrNull { it.path("key").asText() == key } ?: return null
        val value = relief.path("allowed").asText()
        return if (value.isEmpty()) null else MoneyFormat.format(value, currency)
    }
}
