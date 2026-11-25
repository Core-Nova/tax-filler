package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.DeclaredChild
import bg.taxfiller.submission.model.DeclaredPerson

/**
 * Parts I and II of forms 2005 and 2006 on a helper sheet, item by item as the official form numbers them: the
 * declarant (т. 1 to 4) and one table per child (т. 1 to 6 the declarant's role, т. 6.1 to 6.8 the child, т. 7 the
 * other parent; form 2006 lists only the children with a disability and adds the decision). A value the sheet cannot
 * show (not given, or a personal number masked for a delegate) is a blank line. Never logs.
 */
internal object DeclarationSheet {
    const val FORM_2005 = "2005"
    const val FORM_2006 = "2006"
    private const val BLANK = "............................"
    private const val TICK = "[ X ]"
    private const val BLANK_CHILD_TABLES = 2

    enum class Availability { FILLED, CHANGED, NONE }

    private val ROLES =
        mapOf(
            "parent" to Pair("т. 1 родител, който не е лишен от родителски права", "item 1 parent not deprived of parental rights"),
            "foster_parent" to Pair("т. 2 приемен родител", "item 2 foster parent"),
            "guardian" to Pair("т. 3 настойник или попечител", "item 3 guardian or trustee"),
            "relative_family" to
                Pair("т. 4 член на семейство на роднини или близки", "item 4 member of a family of relatives or close persons"),
            "parent_after_divorce" to
                Pair("т. 5 родител без упражняване на родителските права след развод", "item 5 parent without custody after a divorce"),
            "parent_unmarried" to
                Pair("т. 6 родител без упражняване на родителските права, без брак", "item 6 parent without custody, parents not married"),
        )

    fun write(
        writer: PdfPageWriter,
        form: String,
        data: ChildrenDeclaration?,
        availability: Availability,
    ) {
        note(writer, availability)
        writer.section("Част I. Данни за декларатора", "Part I. The declarant")
        person(writer, data?.declarant, "т. 1", "т. 3")
        residenceRow(writer, "т. 4 Местно лице за годината на", "item 4 Resident for the year in", data?.taxResidence)
        val children = data?.children.orEmpty().filter { form == FORM_2005 || it.disabled }
        if (children.isEmpty()) {
            repeat(BLANK_CHILD_TABLES) { childTable(writer, form, it + 1, null) }
        } else {
            children.forEachIndexed { i, child -> childTable(writer, form, i + 1, child) }
        }
    }

    private fun note(
        writer: PdfPageWriter,
        availability: Availability,
    ) {
        val text =
            when (availability) {
                Availability.FILLED -> return
                Availability.CHANGED ->
                    "„Твоите данни“ са променени след подготовката: попълнете данните на ръка или подгответе декларацията отново. / " +
                        "Your details changed after this preparation: fill the data in by hand or prepare the return again."
                Availability.NONE ->
                    "Няма въведени данни за децата: попълнете ги на ръка или ги въведете в „Твоите данни“. / " +
                        "No children data were given: fill them in by hand or enter them in Your details."
            }
        writer.note(text)
    }

    private fun childTable(
        writer: PdfPageWriter,
        form: String,
        index: Int,
        child: DeclaredChild?,
    ) {
        writer.gap()
        writer.section("Част II. Таблица $index", "Part II. Table $index")
        val role = child?.role?.let { ROLES[it] }
        writer.row("Към 31 декември съм (т. 1 до 6)", "On 31 December I am (items 1 to 6)", role?.first ?: BLANK)
        if (role != null) writer.row(role.second, "", "")
        writer.row("т. 6 Дете", "item 6 Child", "")
        person(writer, child?.person, "т. 6.4", null)
        writer.row("т. 6.5 Дата на раждане", "item 6.5 Date of birth", child?.birthDate?.let(::dayFirst) ?: BLANK)
        residenceRow(
            writer,
            "т. 6.6 / 6.7 Към 31 декември е местно лице на",
            "items 6.6 / 6.7 Resident on 31 December in",
            child?.residence,
        )
        writer.row(
            "т. 6.8 Не е настанено на пълна държавна издръжка",
            "item 6.8 Not placed in full state care",
            if (child?.notInStateCare == true) TICK else "[   ]",
        )
        if (form == FORM_2006) decision(writer, child)
        writer.row("т. 7 Друг родител", "item 7 Other parent", "")
        person(writer, child?.otherParent, "т. 7.4", null)
    }

    private fun decision(
        writer: PdfPageWriter,
        child: DeclaredChild?,
    ) {
        val d = child?.decision
        writer.row("Решение на ТЕЛК/НЕЛК: номер", "Disability decision: number", d?.number ?: BLANK)
        writer.row("Решение на ТЕЛК/НЕЛК: дата", "Disability decision: date", d?.date?.let(::dayFirst) ?: BLANK)
        writer.row("Валидно до", "Valid until", d?.validUntil?.let(::dayFirst) ?: if (d != null) "пожизнено / for life" else BLANK)
    }

    /** Names and personal number of one person; with [codeItem] also the code of the number (1 ЕГН, 3 ЛНЧ). */
    private fun person(
        writer: PdfPageWriter,
        p: DeclaredPerson?,
        idItem: String,
        codeItem: String?,
    ) {
        val id = p?.personalId?.takeUnless { it.contains('*') }
        writer.row("$idItem ЕГН/ЛН/ЛНЧ", "$idItem Personal number", id ?: BLANK)
        if (codeItem !=
            null
        ) {
            writer.row("$codeItem Код по т. 1", "$codeItem Code of item 1", id?.let { codeOf(p?.personalIdKind) } ?: BLANK)
        }
        writer.row("Собствено име", "First name", p?.firstName ?: BLANK)
        writer.row("Презиме", "Middle name", p?.middleName ?: BLANK)
        writer.row("Фамилно име", "Last name", p?.lastName ?: BLANK)
    }

    private fun residenceRow(
        writer: PdfPageWriter,
        labelBg: String,
        labelEn: String,
        residence: String?,
    ) {
        val value =
            when (residence) {
                "BG" -> "България / Bulgaria"
                "EU_EEA" -> "ЕС или ЕИП / EU or EEA"
                else -> BLANK
            }
        writer.row(labelBg, labelEn, value)
    }

    private fun codeOf(kind: String?): String =
        when (kind) {
            "EGN" -> "1"
            "LNCH" -> "3"
            else -> BLANK
        }

    /** ISO `yyyy-mm-dd` as the form writes dates, `dd.mm.yyyy`; anything else as it is. */
    private fun dayFirst(iso: String): String {
        val parts = iso.split('-')
        return if (parts.size == DATE_PARTS) "${parts[2]}.${parts[1]}.${parts[0]}" else iso
    }

    private const val DATE_PARTS = 3
}
