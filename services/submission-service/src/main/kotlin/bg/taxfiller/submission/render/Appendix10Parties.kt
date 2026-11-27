package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.DeclaredHome
import bg.taxfiller.submission.model.DeclaredSpouse
import bg.taxfiller.submission.model.PartiesNeeded
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.ReliefParties

/**
 * The personal data Appendix 10 asks for that the engine never sees, printed right after the appendix's rows: the
 * spouse of the young-family relief (Part V т. 3 and т. 6) and the address of the repaired home (Part VIII т. 3).
 * Each block appears only when the stored computation claims its relief ([PartiesNeeded]). The values come from
 * "Your details" ([ReliefParties], read from filing-service at download time, never stored in the snapshot) when they
 * belong to the preparation's own case version; otherwise, and for a personal number the caller may not see whole,
 * the lines are blank for the person to fill by hand. Never logs.
 */
internal object Appendix10Parties {
    private const val BLANK = "............................"
    private const val EGN_CODE = "1"
    private const val LNCH_CODE = "3"

    private val SIGNERS =
        mapOf(
            "self" to "декларатора / the declarant",
            "spouse" to "съпруга или съпругата / the spouse",
            "both" to "и двамата / both",
        )

    fun write(
        writer: PdfPageWriter,
        preparation: Preparation,
        parties: ReliefParties?,
    ) {
        val needed = PartiesNeeded.of(preparation.snapshot["computation"])
        if (!needed.any) return
        val usable = parties?.takeIf { it.caseVersion == preparation.caseVersion }
        if (needed.spouse) spouse(writer, usable?.spouse, availability(parties, usable))
        if (needed.home) home(writer, usable?.home, availability(parties, usable))
    }

    private fun availability(
        parties: ReliefParties?,
        usable: ReliefParties?,
    ): String? =
        when {
            usable != null -> null
            parties != null ->
                "„Твоите данни“ са променени след подготовката: попълнете данните на ръка или подгответе декларацията отново. / " +
                    "Your details changed after this preparation: fill the data in by hand or prepare the return again."
            else ->
                "Данните не можаха да се прочетат от „Твоите данни“: попълнете ги на ръка. / " +
                    "The data could not be read from Your details: fill them in by hand."
        }

    private fun spouse(
        writer: PdfPageWriter,
        s: DeclaredSpouse?,
        note: String?,
    ) {
        writer.gap()
        writer.section(
            "Приложение № 10, част V: съпруг или съпруга (т. 3 и т. 6)",
            "Appendix No. 10, Part V: spouse (items 3 and 6)",
        )
        if (note != null) writer.note(note)
        writer.row(
            "т. 3 Договорът за кредит е подписан от",
            "item 3 The loan contract was signed by",
            s?.loanSignedBy?.let { SIGNERS[it] } ?: BLANK,
        )
        writer.row("т. 6.1 Собствено име", "item 6.1 First name", s?.firstName ?: BLANK)
        writer.row("т. 6.2 Презиме", "item 6.2 Middle name", s?.middleName ?: BLANK)
        writer.row("т. 6.3 Фамилно име", "item 6.3 Last name", s?.lastName ?: BLANK)
        val id = s?.personalId?.takeUnless { it.contains('*') }
        writer.row("т. 6.4 ЕГН/ЛНЧ", "item 6.4 Personal number", id ?: BLANK)
        writer.row("т. 6.5 Код по т. 6.4", "item 6.5 Code of item 6.4", id?.let(::codeOf) ?: BLANK)
    }

    private fun home(
        writer: PdfPageWriter,
        h: DeclaredHome?,
        note: String?,
    ) {
        writer.gap()
        writer.section(
            "Приложение № 10, част VIII: адрес на жилището (т. 3)",
            "Appendix No. 10, Part VIII: address of the home (item 3)",
        )
        if (note != null) writer.note(note)
        writer.row("т. 3.1 Област", "item 3.1 Region", h?.region ?: BLANK)
        writer.row("т. 3.2 Община", "item 3.2 Municipality", h?.municipality ?: BLANK)
        writer.row("т. 3.3 Населено място", "item 3.3 Town or village", h?.settlement ?: BLANK)
        writer.row("т. 3.4 Пощенски код", "item 3.4 Postcode", h?.postcode ?: BLANK)
        writer.row(
            "т. 3.5 Улица, номер, блок, вход, етаж, апартамент",
            "item 3.5 Street, number, block, entrance, floor, flat",
            h?.street ?: BLANK,
        )
    }

    /** `1` for an ЕГН, `3` for an ЛНЧ, told from the whole number; blank when it is neither. */
    internal fun codeOf(number: String): String =
        when {
            PersonalNumbers.isEgn(number) -> EGN_CODE
            PersonalNumbers.isLnch(number) -> LNCH_CODE
            else -> BLANK
        }
}
