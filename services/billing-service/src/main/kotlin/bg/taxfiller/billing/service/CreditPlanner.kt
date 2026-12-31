package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.CreditAsk
import bg.taxfiller.billing.model.CreditPart
import bg.taxfiller.billing.model.CreditPlan
import bg.taxfiller.billing.model.CreditTooHighException
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.math.RoundingMode
import java.util.UUID

/**
 * How much of a document's lines is still to be credited, and what a credit note takes of it (V50). The document keeps
 * what was credited per line (`creditedLines`) and in all (`credited`), in its own currency; a note never takes more than
 * the rest (422 `credit_too_high`). Pure: the caller holds the document's row locked, so two notes at once cannot both
 * take the same rest.
 */
object CreditPlanner {
    private const val CENTS = 2
    private val HUNDRED = BigDecimal(100)
    private const val LINE_ID = "lineId"
    private const val AMOUNT_FIELD = "amount"

    /** What is left of one line: [net] and [vat], and whether nothing of it was credited yet. */
    private data class Rest(
        val line: JsonNode,
        val net: BigDecimal,
        val vat: BigDecimal,
        val untouched: Boolean,
    ) {
        val id: UUID? = uuidIn(line, InvoiceLines.ID)
        val rate: BigDecimal = decimalIn(line, InvoiceLines.VAT_RATE)
        val total: BigDecimal get() = net + vat

        fun all(): CreditPart = CreditPart(line, net, vat, whole = untouched)

        fun part(
            net: BigDecimal,
            vat: BigDecimal,
        ): CreditPart =
            if (net.compareTo(this.net) == 0 &&
                vat.compareTo(this.vat) == 0
            ) {
                all()
            } else {
                CreditPart(line, net, vat, whole = false)
            }
    }

    /** What a credit note of [ask] takes from the document [data]. */
    fun plan(
        data: JsonNode,
        ask: CreditAsk,
    ): CreditPlan {
        val rests = restsOf(data)
        val creditable = rests.sumOf { it.total }
        val parts =
            when (ask) {
                is CreditAsk.Rest -> return everything(rests)
                is CreditAsk.Amount -> byAmount(rests, ask.total, creditable)
                is CreditAsk.Lines -> byLines(rests, ask, creditable)
            }
        val taken = parts.sumOf { it.total }
        val net = rests.sumOf { it.net } - parts.sumOf { it.net }
        val vat = rests.sumOf { it.vat } - parts.sumOf { it.vat }
        if (taken.signum() <= 0 || taken > creditable) throw CreditTooHighException(creditable)
        if (ask is CreditAsk.Lines && (net.signum() < 0 || vat.signum() < 0)) throw CreditTooHighException(creditable)
        if (net.signum() == 0 && vat.signum() == 0) return everything(rests)
        val freed = if (ask is CreditAsk.Lines) finished(rests, parts) else emptySet()
        return CreditPlan(parts, full = false, freedLines = freed)
    }

    /** [data] of the credited document with [plan] of note [noteId] entered. */
    fun entered(
        data: ObjectNode,
        plan: CreditPlan,
        noteId: UUID,
    ): ObjectNode {
        val next = data.deepCopy()
        next.putMoney(InvoiceKind.CREDITED_AMOUNT, amountIn(data, InvoiceKind.CREDITED_AMOUNT) + plan.total)
        val credited = next.withArray(InvoiceKind.CREDITED_LINES)
        plan.parts.forEach { part ->
            val id = part.line.path(InvoiceLines.ID).asText()
            val entry = credited.filterIsInstance<ObjectNode>().firstOrNull { it.path(LINE_ID).asText() == id } ?: credited.addObject()
            entry.put(LINE_ID, id)
            entry.put(InvoiceLines.NET, InvoiceMath.text(decimalIn(entry, InvoiceLines.NET) + part.net))
            entry.put(InvoiceLines.VAT, InvoiceMath.text(decimalIn(entry, InvoiceLines.VAT) + part.vat))
        }
        next.withArray(InvoiceKind.CREDIT_NOTE_IDS).add(noteId.toString())
        return next
    }

    private fun restsOf(data: JsonNode): List<Rest> {
        val credited = data.path(InvoiceKind.CREDITED_LINES).associateBy { it.path(LINE_ID).asText() }
        return data.path(InvoiceKind.LINES).map { line ->
            val before = credited[line.path(InvoiceLines.ID).asText()]
            Rest(
                line,
                decimalIn(line, InvoiceLines.NET) - (before?.let { decimalIn(it, InvoiceLines.NET) } ?: BigDecimal.ZERO),
                decimalIn(line, InvoiceLines.VAT) - (before?.let { decimalIn(it, InvoiceLines.VAT) } ?: BigDecimal.ZERO),
                untouched = before == null,
            )
        }
    }

    private fun everything(rests: List<Rest>): CreditPlan {
        val open = rests.filter { it.untouched || it.net.signum() != 0 || it.vat.signum() != 0 }
        return CreditPlan(open.map { it.all() }, full = true, freedLines = rests.mapNotNull { it.id }.toSet())
    }

    /** [amount] with VAT over the lines in their order; lines of several VAT rates must be named (400 `lines_required`). */
    private fun byAmount(
        rests: List<Rest>,
        amount: BigDecimal,
        creditable: BigDecimal,
    ): List<CreditPart> {
        if (amount > creditable) throw CreditTooHighException(creditable)
        val open = rests.filter { it.total.signum() != 0 }
        if (amount.compareTo(creditable) == 0) return open.map { it.all() }
        if (open.map { it.rate.stripTrailingZeros() }.distinct().size > 1) throw ValidationFailedException(AMOUNT_FIELD, "lines_required")
        val parts = mutableListOf<CreditPart>()
        var left = amount
        for (rest in open.filter { it.total.signum() > 0 }) {
            val take = left.min(rest.total)
            if (take.signum() > 0) parts += split(rest, take)
            left -= take
        }
        return parts
    }

    /** [take] (with VAT) of [rest]: the net at the line's rate, half up to cents, and the VAT the remainder. */
    private fun split(
        rest: Rest,
        take: BigDecimal,
    ): CreditPart {
        if (take.compareTo(rest.total) == 0) return rest.all()
        val net = take.multiply(HUNDRED).divide(HUNDRED + rest.rate, CENTS, RoundingMode.HALF_UP).min(rest.net)
        val vat = (take - net).min(rest.vat)
        return rest.part(take - vat, vat)
    }

    private fun byLines(
        rests: List<Rest>,
        ask: CreditAsk.Lines,
        creditable: BigDecimal,
    ): List<CreditPart> {
        val byId = rests.associateBy { it.id }
        val seen = mutableSetOf<UUID>()
        return ask.lines.mapIndexed { index, wanted ->
            val field = "${InvoiceKind.LINES}[$index].$LINE_ID"
            if (!seen.add(wanted.lineId)) throw ValidationFailedException(field, "duplicate")
            val rest = byId[wanted.lineId] ?: throw ValidationFailedException(field, "not_found")
            val net = wanted.net ?: rest.net
            if (net.signum() == 0 && wanted.net != null) throw ValidationFailedException("${InvoiceKind.LINES}[$index].net", "not_positive")
            if (net.signum() != rest.net.signum() ||
                net.abs() > rest.net.abs() ||
                net.signum() == 0
            ) {
                throw CreditTooHighException(creditable)
            }
            if (net.compareTo(rest.net) == 0) rest.all() else rest.part(net, partVat(rest, net))
        }
    }

    /** The VAT of [net] at the line's rate, never more than what is left of the line's. */
    private fun partVat(
        rest: Rest,
        net: BigDecimal,
    ): BigDecimal {
        val vat = InvoiceMath.vatOf(net, rest.rate)
        return if (vat.abs() > rest.vat.abs()) rest.vat else vat
    }

    /** The lines [parts] credit to the end. */
    private fun finished(
        rests: List<Rest>,
        parts: List<CreditPart>,
    ): Set<UUID> {
        val ended = parts.filter { part -> rests.any { it.line === part.line && it.net.compareTo(part.net) == 0 } }
        return ended.mapNotNull { uuidIn(it.line, InvoiceLines.ID) }.toSet()
    }
}
