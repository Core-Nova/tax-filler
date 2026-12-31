package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerFacts
import bg.taxfiller.practice.model.ConsumerLine
import bg.taxfiller.practice.model.ConsumerStatement
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.LocalText
import bg.taxfiller.practice.model.PriceBasis
import java.math.BigDecimal
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * The information a private person is given before accepting a proposal (V44; ЗЗП чл. 47, 50, 52а, 55 `[verify]`), in
 * Bulgarian and English, with the two early-start statements, the withdrawal statement and the model form (the same words
 * as the platform's own plans and terms, Annex 1). A draft until a lawyer has read it. Any change of words needs a new
 * [VERSION]; what was shown is kept whole.
 */
object ConsumerTexts {
    const val VERSION = "2026-12"

    val EXPRESS_REQUEST =
        ConsumerStatement(
            VERSION,
            LocalText(
                "Изрично искам услугата да започне веднага, преди да е изтекъл срокът за отказ.",
                "I expressly ask that the service starts at once, before the withdrawal period has ended.",
            ),
        )
    val ACKNOWLEDGEMENT =
        ConsumerStatement(
            VERSION,
            LocalText(
                "Знам, че губя правото си на отказ, когато услугата бъде изпълнена изцяло, и че ако се откажа преди това, ще платя " +
                    "частта от цената за вече изпълненото.",
                "I know that I lose my right of withdrawal once the service has been performed in full, and that if I withdraw before " +
                    "then I pay the part of the price for what was already performed.",
            ),
        )
    val WITHDRAWAL =
        ConsumerStatement(
            VERSION,
            LocalText(
                "Уведомявам, че се отказвам от договора си за услугите по това предложение.",
                "I give notice that I withdraw from my contract for the services in this proposal.",
            ),
        )

    private val DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy")
    private val SPACES = Regex("[\\s\\p{Cntrl}\\u2028\\u2029]+")
    private const val UNSET = "-"

    fun modelForm(trader: FirmLegalDetails): LocalText {
        val to = listOf(trader.name, trader.address, trader.email).joinToString(", ") { line(it) }
        return LocalText(
            "(Попълнете и изпратете този формуляр само ако желаете да се откажете от договора.)\n- До: $to\n" +
                "- С настоящото уведомявам/уведомяваме*, че се отказвам/отказваме* от сключения от мен/нас* договор за предоставяне на " +
                "следната услуга*: [ ]\n- Поръчано на*/получено на*: [ ]\n- Име на потребителя/ите: [ ]\n- Адрес на " +
                "потребителя/ите: [ ]\n" +
                "- Подпис на потребителя/ите (само ако формулярът е на хартия): [ ]\n- Дата: [ ]\n* Ненужното се зачертава.",
            "(Fill in and send this form only if you want to withdraw from the contract.)\n- To: $to\n" +
                "- I/We* hereby give notice that I/we* withdraw from my/our* contract for the provision of the following service*: [ ]\n" +
                "- Ordered on*/received on*: [ ]\n- Name of the consumer(s): [ ]\n- Address of the consumer(s): [ ]\n" +
                "- Signature of the consumer(s) (only if this form is on paper): [ ]\n- Date: [ ]\n* Delete as appropriate.",
        )
    }

    fun information(facts: ConsumerFacts): LocalText = LocalText(bg(facts), en(facts))

    private fun bg(f: ConsumerFacts): String =
        listOf(
            "ИНФОРМАЦИЯ ЗА ПОТРЕБИТЕЛЯ ПРЕДИ ДОГОВОРА\nВерсия: $VERSION",
            "1. С кого сключвате договор\n${traderBg(f.trader)}",
            "2. Какво получавате\n" + f.lines.joinToString("\n") { "- ${what(it)}${termBg(it)}" },
            "3. Цена\n" + f.lines.joinToString("\n") { "- ${line(it.name)}: ${priceBg(it)}" } + "\n" + totalBg(f),
            "4. Срок на договора\nЗа всяка услуга срокът е посочен в точка 2. Услуга без крайна дата продължава, докато договорът бъде " +
                "прекратен; ако предложението не казва как става това, попитайте кантората, преди да приемете.",
            "5. Право на отказ\nМожете да се откажете от договора до ${f.withdrawalDays} дни след деня, в който е сключен, без да " +
                "посочвате причина. Използвайте „Откажете се от договора тук“ в портала, или изпратете на кантората ясно изявление или " +
                "формуляра по-долу. Кантората връща платеното до ${f.refundDays} дни от получаването на отказа, със средството, с което " +
                "сте платили.",
            "6. Кога започва работата\nБез вашето изрично искане работата не започва, преди срокът за отказ да е изтекъл, и при отказ не " +
                "дължите нищо. Ако искате да започне веднага, отбележете и двете:\n- ${f.expressRequest.text.bg}\n- " +
                "${f.acknowledgement.text.bg}\nТогава правото на отказ отпада, когато услугата е изпълнена изцяло, а при " +
                "отказ преди това плащате само частта от " +
                "цената за изпълненото до изявлението ви.",
            "7. Стандартен формуляр за отказ\n${f.modelForm.bg}",
        ).joinToString("\n\n")

    private fun en(f: ConsumerFacts): String =
        listOf(
            "INFORMATION FOR THE CONSUMER BEFORE THE CONTRACT\nVersion: $VERSION",
            "1. Who you are contracting with\n${traderEn(f.trader)}",
            "2. What you get\n" + f.lines.joinToString("\n") { "- ${what(it)}${termEn(it)}" },
            "3. Price\n" + f.lines.joinToString("\n") { "- ${line(it.name)}: ${priceEn(it)}" } + "\n" + totalEn(f),
            "4. Term of the contract\nThe term of each service is in point 2. A service without an end date goes on until " +
                "the contract is " +
                "ended; if the proposal does not say how, ask the firm before you accept.",
            "5. Right of withdrawal\nYou can withdraw from the contract up to ${f.withdrawalDays} days after the day it is made, without " +
                "giving a reason. Use \"Withdraw from the contract here\" in the portal, or send the firm a clear statement or the form " +
                "below. The firm pays back what you paid within ${f.refundDays} days of receiving the withdrawal, by the " +
                "means you paid with.",
            "6. When the work starts\nWithout your express request no work starts before the withdrawal period has ended, and if you " +
                "withdraw you owe nothing. If you want it to start at once, tick both:\n- ${f.expressRequest.text.en}\n- " +
                "${f.acknowledgement.text.en}\nThe right of withdrawal then ends once the service has been performed in " +
                "full, and if you withdraw " +
                "before that you pay only the part of the price for what was performed until your statement.",
            "7. Model withdrawal form\n${f.modelForm.en}",
        ).joinToString("\n\n")

    private fun traderBg(t: FirmLegalDetails): String {
        val vat = if (t.vatRegistered == true) "регистрирана по ЗДДС, номер ${line(t.vatNumber)}" else "не е регистрирана по ЗДДС"
        return "${line(t.name)}, ${line(t.registerEntry)}\nСедалище: ${line(t.seat)}\nАдрес: ${line(t.address)}\n" +
            "Телефон: ${line(t.phone)}\nИмейл: ${line(t.email)}\nДДС: $vat"
    }

    private fun traderEn(t: FirmLegalDetails): String {
        val vat = if (t.vatRegistered == true) "registered, number ${line(t.vatNumber)}" else "not registered"
        return "${line(t.name)}, ${line(t.registerEntry)}\nSeat: ${line(t.seat)}\nAddress: ${line(t.address)}\n" +
            "Phone: ${line(t.phone)}\nE-mail: ${line(t.email)}\nVAT: $vat"
    }

    private fun what(l: ConsumerLine): String {
        val description = l.description?.let { ": ${line(it)}" }.orEmpty()
        return line(l.name) + description + l.entityName?.let { " (${line(it)})" }.orEmpty()
    }

    private fun termBg(l: ConsumerLine): String =
        listOfNotNull(
            l.period?.let { "за период $it" },
            l.from?.let { "от ${day(it)}" },
            l.to?.let { "до ${day(it)}" } ?: "без крайна дата".takeIf { l.basis == PriceBasis.BY_TIME },
        ).joinToString("") { "; $it" }

    private fun termEn(l: ConsumerLine): String =
        listOfNotNull(
            l.period?.let { "for period $it" },
            l.from?.let { "from ${day(it)}" },
            l.to?.let { "until ${day(it)}" } ?: "no end date".takeIf { l.basis == PriceBasis.BY_TIME },
        ).joinToString("") { "; $it" }

    private fun priceBg(l: ConsumerLine): String {
        val vat = l.vatRate?.let { "с включен ДДС ${rate(it)} %" } ?: "кантората не начислява ДДС"
        val per =
            when {
                l.basis == PriceBasis.METERED -> UNITS.getValue(l.unit.orEmpty()).bg
                l.basis == PriceBasis.BY_WORK -> "за цялата работа"
                else -> RECURRENCES.getValue(l.recurrence).bg
            }
        return "${money(l.gross)} ${l.currency} $per ($vat)" + l.priceTerms?.let { "; ${line(it.bg)}" }.orEmpty()
    }

    private fun priceEn(l: ConsumerLine): String {
        val vat = l.vatRate?.let { "including VAT ${rate(it)} %" } ?: "the firm charges no VAT"
        val per =
            when {
                l.basis == PriceBasis.METERED -> UNITS.getValue(l.unit.orEmpty()).en
                l.basis == PriceBasis.BY_WORK -> "for the whole work"
                else -> RECURRENCES.getValue(l.recurrence).en
            }
        return "${money(l.gross)} ${l.currency} $per ($vat)" + l.priceTerms?.let { "; ${line(it.en)}" }.orEmpty()
    }

    private fun totalBg(f: ConsumerFacts): String =
        f.totalGross?.let { "Общо, за един период на всяка услуга: ${money(it)} ${f.currency}, с всички данъци." }
            ?: "Общата цена зависи от количеството и не може да се посочи предварително; изчислява се по цените по-горе."

    private fun totalEn(f: ConsumerFacts): String =
        f.totalGross?.let { "Total, for one period of each service: ${money(it)} ${f.currency}, all taxes included." }
            ?: "The total depends on the quantity and cannot be given in advance; it is worked out from the prices above."

    private fun day(date: LocalDate): String = DAY.format(date)

    private fun money(amount: BigDecimal): String = amount.setScale(2).toPlainString()

    private fun rate(percent: BigDecimal): String = percent.stripTrailingZeros().toPlainString()

    /** A value on one line, so none can add a line to the text. */
    private fun line(value: String?): String =
        value
            .orEmpty()
            .replace(SPACES, " ")
            .trim()
            .ifEmpty { UNSET }

    private val RECURRENCES =
        mapOf(
            "monthly" to LocalText("на месец", "a month"),
            "quarterly" to LocalText("на тримесечие", "a quarter"),
            "yearly" to LocalText("на година", "a year"),
        )
    private val UNITS =
        mapOf(
            "per_hour" to LocalText("на час", "an hour"),
            "per_employee" to LocalText("на служител", "per employee"),
            "per_return" to LocalText("на декларация", "per return"),
            "percentage" to LocalText("постоянна част", "fixed part"),
        )
}
