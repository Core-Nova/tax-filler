package bg.taxfiller.practice.service

import com.fasterxml.jackson.databind.JsonNode
import java.security.MessageDigest
import java.util.HexFormat

/**
 * What the client signs, as a hash (AF32): the title, the letter text, the validity and each line's service, entity,
 * dates, fee and its terms (unit, minimum, percentage, bands; only when there are any), in this order, joined by `|` and a newline per line, then SHA-256 as lower-case hex. Amounts are
 * written as stored (decimal strings), so a changed fee or text always changes the hash, and the acceptance quotes it
 * to show what version it applied to. A qualified signature (AF33 phase 2) signs the same bytes.
 */
object ProposalLetter {
    /** The default letter text (Bulgarian) when the firm sent none: names nobody, amounts are in the lines. */
    const val DEFAULT_BG =
        "Предлагаме Ви счетоводно обслужване съгласно изброените услуги и възнаграждения. " +
            "Предложението е валидно до посочената дата. С приемането му се сключва договор за изброените услуги, " +
            "а възнагражденията се дължат по уговорените срокове."

    fun contentHash(data: JsonNode): String {
        val lines =
            data.path(ProposalRules.LINES).joinToString("\n") { line ->
                val base =
                    listOf(
                        line.path(ProposalRules.SERVICE_KEY).asText(),
                        line.path(ProposalRules.ENTITY_ID).asText(data.path(ProposalRules.ENTITY_ID).asText()),
                        line.path(ProposalRules.FROM).asText(),
                        line.path("to").asText(),
                        line.path(ProposalRules.FEE).path("amount").asText(),
                        line.path(ProposalRules.FEE).path("currency").asText(),
                    )
                (base + FeeTerms.signedText(line)).joinToString("|")
            }
        val text = listOf(data.path("title").asText(), data.path(ProposalRules.LETTER).asText(), data.path("validUntil").asText(), lines)
        val digest = MessageDigest.getInstance("SHA-256").digest(text.joinToString("\n").toByteArray(Charsets.UTF_8))
        return HexFormat.of().formatHex(digest)
    }
}
