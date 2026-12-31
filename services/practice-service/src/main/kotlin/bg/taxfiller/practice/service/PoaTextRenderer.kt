package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.PoaFacts
import bg.taxfiller.practice.model.PoaText
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Writes the full text of a power of attorney (V45): the parties, the authority, each capability in plain words, the
 * expiry and the right to withdraw at any time (ЗЗД чл. 38). The Bulgarian text governs. The wording is a draft until a
 * lawyer has read it, and the form the NRA and the NSSI ask for is `[verify]`: so the text itself says that approving it
 * is not a signature before the authority. Any change of wording needs a new [VERSION]; approved texts are kept whole.
 */
object PoaTextRenderer {
    /** The version of the wording below. */
    const val VERSION = "2026-12"

    private const val PERSON = "person"
    private const val VAT = "vat"
    private val DATE_BG = DateTimeFormatter.ofPattern("dd.MM.yyyy")
    private val DATE_EN = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH)
    private val SPACES = Regex("[\\s\\p{Cntrl}\\u2028\\u2029]+")

    fun render(facts: PoaFacts): PoaText = PoaText(VERSION, bg(facts), en(facts))

    private fun bg(f: PoaFacts): String =
        listOf(
            "ПЪЛНОМОЩНО",
            "Версия на текста: $VERSION. Меродавен е българският текст.",
            "1. Страни\nУпълномощител: ${principal(f, "ЕИК/БУЛСТАТ")}.\nУпълномощен: ${holderBg(f)}.",
            "2. Пред кого важи\n${authorityBg(f.scope)}.",
            "3. Какво може да прави упълномощеният от името на упълномощителя\n" +
                bullets(f.capabilities) { capabilityBg(it) } +
                "\nУпълномощеният няма други права по това пълномощно.",
            "4. Срок\n" +
                (f.expiresOn?.let { "До ${DATE_BG.format(it)} г. включително." } ?: "Без краен срок, докато не бъде оттеглено."),
            "5. Оттегляне\nУпълномощителят може да оттегли пълномощното по всяко време, без да посочва причина и без да дължи " +
                "нещо за това. Отказ от това право няма сила. Оттеглянето се прави в портала на кантората или със съобщение до нея.",
            "6. Какво означава одобрението\nС одобрението упълномощителят потвърждава, че е прочел този текст и е съгласен с него. " +
                "Това още не е подпис пред органа по точка 2. Кантората ще обясни как да се подпише пълномощното.",
        ).joinToString("\n\n")

    private fun en(f: PoaFacts): String =
        listOf(
            "POWER OF ATTORNEY",
            "Text version: $VERSION. This is a translation; the Bulgarian text governs.",
            "1. Parties\nPrincipal: ${principal(f, "company number (EIK/BULSTAT)")}.\nAuthorised party: ${holderEn(f)}.",
            "2. Before whom it applies\n${authorityEn(f.scope)}.",
            "3. What the authorised party may do on behalf of the principal\n" +
                bullets(f.capabilities) { capabilityEn(it) } +
                "\nThe authorised party has no other rights under this power of attorney.",
            "4. Term\n" + (f.expiresOn?.let { "Until ${en(it)} inclusive." } ?: "No end date, until it is withdrawn."),
            "5. Withdrawal\nThe principal may withdraw the power of attorney at any time, without giving a reason and without owing " +
                "anything for it. A waiver of this right has no effect. It is withdrawn in the firm's portal or by a message to the firm.",
            "6. What approval means\nBy approving, the principal confirms having read this text and agreeing with it. " +
                "This is not yet a signature before the authority in point 2. The firm will explain how to sign the power of attorney.",
        ).joinToString("\n\n")

    private fun en(date: LocalDate): String = DATE_EN.format(date)

    /** A person's identifier is not printed: the document that is really signed carries it. */
    private fun principal(
        f: PoaFacts,
        numberLabel: String,
    ): String {
        val number = f.principalRegisterId?.takeIf { f.principalKind != PERSON && it.isNotBlank() }
        return listOfNotNull(line(f.principalName), number?.let { "$numberLabel ${line(it)}" }).joinToString(", ")
    }

    private fun holderBg(f: PoaFacts): String {
        val firm =
            "${line(f.firm.name)} (${line(f.firm.registerEntry)}), седалище: ${line(f.firm.seat)}, адрес: ${line(f.firm.address)}"
        return f.holderName?.let { "${line(it)}, който работи за счетоводната кантора $firm" } ?: "счетоводната кантора $firm"
    }

    private fun holderEn(f: PoaFacts): String {
        val firm =
            "${line(f.firm.name)} (${line(f.firm.registerEntry)}), seat: ${line(f.firm.seat)}, address: ${line(f.firm.address)}"
        return f.holderName?.let { "${line(it)}, who works for the accounting firm $firm" } ?: "the accounting firm $firm"
    }

    private fun authorityBg(scope: String): String {
        val names = Authorities.of(scope).sorted().map { if (it == Authorities.NRA) NRA_BG else NSSI_BG }
        return names.joinToString(" и ") + if (scope == VAT) ", само по въпроси на данъка върху добавената стойност (ДДС)" else ""
    }

    private fun authorityEn(scope: String): String {
        val names = Authorities.of(scope).sorted().map { if (it == Authorities.NRA) NRA_EN else NSSI_EN }
        return names.joinToString(" and ") + if (scope == VAT) ", on value added tax (VAT) matters only" else ""
    }

    private fun capabilityBg(key: String): String =
        when (key) {
            Authorities.FILING -> "да подава декларации и други документи"
            Authorities.ESERVICES -> "да ползва електронните услуги на органа, включително да вижда данните, които те показват"
            Authorities.REPRESENTATION -> "да представлява упълномощителя: да дава обяснения и да подава и получава документи"
            else -> error("no text for capability $key")
        }

    private fun capabilityEn(key: String): String =
        when (key) {
            Authorities.FILING -> "file returns and other documents"
            Authorities.ESERVICES -> "use the authority's electronic services, including seeing the data they show"
            Authorities.REPRESENTATION -> "represent the principal: give explanations and submit and receive documents"
            else -> error("no text for capability $key")
        }

    private fun bullets(
        keys: List<String>,
        text: (String) -> String,
    ): String = keys.sorted().joinToString("\n") { "- ${text(it)};" }

    /** A value on one line, so a name can never add a line of its own to the text. */
    private fun line(value: String?): String = value.orEmpty().replace(SPACES, " ").trim()

    private const val NRA_BG = "Национална агенция за приходите (НАП)"
    private const val NRA_EN = "National Revenue Agency (NRA)"
    private const val NSSI_BG = "Национален осигурителен институт (НОИ)"
    private const val NSSI_EN = "National Social Security Institute (NSSI)"
}
