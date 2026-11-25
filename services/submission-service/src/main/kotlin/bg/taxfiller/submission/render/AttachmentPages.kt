package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.Preparation
import com.fasterxml.jackson.databind.JsonNode

/**
 * The attachments of Part III that are not appendices (`attachments` of the computation): the list in the header,
 * and one sheet for each declaration the person must sign, form 2005 (row 15, чл. 22в, ал. 8 ЗДДФЛ) and form 2006
 * (row 16, чл. 22г, ал. 7 ЗДДФЛ). The person claiming the relief fills and signs these forms; they are attached
 * unless the relief was used in full through the employer (the computation decides that).
 *
 * The sheet follows the parts of the official form but is not its layout: it is marked as a helper sheet. It is
 * pre-filled from the children in "Your details" ([ChildrenDeclaration], read from filing-service at download time,
 * never stored in the snapshot) when they belong to the preparation's own case version; otherwise, and for any
 * personal number the caller may not see whole, the lines are blank for the person to fill. The statements the person
 * makes by signing (the other parent does not claim the relief) stay unticked. Form 2004 (row 14.1) needs no sheet:
 * its figures print as their own section of rows.
 */
object AttachmentPages {
    private const val BLANK = "............................"
    private const val BOX = "[   ]"

    internal class Sheet(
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
                DeclarationSheet.FORM_2005,
                "children",
                "15",
                "чл. 22в, ал. 8",
                "Детето отговаря на условията на чл. 22в ЗДДФЛ за годината.",
                "The child meets the conditions of Art. 22в for the year.",
            ),
            Sheet(
                DeclarationSheet.FORM_2006,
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
        preparation: Preparation,
        declarations: ChildrenDeclaration?,
    ) {
        val computation = preparation.snapshot["computation"]
        val ids = computation?.get("attachments")?.map { it.path("id").asText() }.orEmpty()
        val usable = declarations?.takeIf { it.caseVersion == preparation.caseVersion }
        for (sheet in sheets.filter { it.form in ids }) {
            writer.pageBreak()
            writeSheet(writer, sheet, amount(computation, sheet.reliefKey, preparation.currency))
            DeclarationSheet.write(writer, sheet.form, usable, availability(declarations, usable))
            writeStatements(writer, sheet)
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
            "ПОМОЩЕН ЛИСТ, НЕ Е ОФИЦИАЛНИЯТ ОБРАЗЕЦ. Данните са от „Твоите данни“; " +
                "пренесете ги в образеца, подпишете го и го приложете. / " +
                "HELPER SHEET, NOT THE OFFICIAL FORM. The data come from Your details; copy them into the form, sign it and attach it.",
        )
        writer.section("Какво трябва да направите", "What you must do")
        writer.row("1. Вземете официалния образец ${sheet.form} от НАП.", "1. Get the official form ${sheet.form} from the NRA.", "")
        writer.row("2. Попълнете го с данните по-долу и го подпишете.", "2. Fill it in with the data below and sign it.", "")
        writer.row(
            "3. Приложете го към декларацията (ред ${sheet.partIIIRow}).",
            "3. Attach it to the return (row ${sheet.partIIIRow}).",
            "",
        )
        if (amount != null) writer.row("Облекчение, което декларацията заявява", "Relief the return claims", amount)
        writer.gap()
    }

    private fun writeStatements(
        writer: PdfPageWriter,
        sheet: Sheet,
    ) {
        writer.gap()
        writer.section("Декларирани обстоятелства (отбелязвате при подписа)", "Statements you make (tick when you sign)")
        writer.row(sheet.conditionBg, sheet.conditionEn, BOX)
        writer.row(
            "Другият родител (приемен родител, близък или роднина) няма да ползва облекчението за годината.",
            "The other parent (foster parent, relative or close person) will not claim the relief for the year.",
            BOX,
        )
        writer.gap()
        writer.row("Дата и подпис на декларатора", "Date and signature of the taxpayer", BLANK)
    }

    private fun availability(
        declarations: ChildrenDeclaration?,
        usable: ChildrenDeclaration?,
    ): DeclarationSheet.Availability =
        when {
            usable != null -> DeclarationSheet.Availability.FILLED
            declarations != null -> DeclarationSheet.Availability.CHANGED
            else -> DeclarationSheet.Availability.NONE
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
