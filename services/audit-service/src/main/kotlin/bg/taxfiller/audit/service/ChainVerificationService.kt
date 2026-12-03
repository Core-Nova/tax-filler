package bg.taxfiller.audit.service

import bg.taxfiller.audit.entity.DecisionRecordEntity
import bg.taxfiller.audit.mapper.DecisionEntityMapper
import bg.taxfiller.audit.model.ChainProblem
import bg.taxfiller.audit.model.ChainReport
import bg.taxfiller.audit.repository.DecisionChainReader
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * Recomputes a day's chain from the stored rows: `seq` runs 1, 2, 3 …, each `prev_hash` is the previous row's hash
 * (zeros for the first) and each hash is the hash of the row's own fields. Reads the day in pages.
 */
class ChainVerificationService(
    private val reader: DecisionChainReader,
    private val mapper: DecisionEntityMapper,
    private val pageSize: Int = DEFAULT_PAGE,
) {
    /** `GET /v1/audit/chain/{day}`: the day as `yyyy-MM-dd`, else 400 `invalid_day`. */
    fun verify(day: String): ChainReport {
        val parsed =
            try {
                LocalDate.parse(day)
            } catch (_: DateTimeParseException) {
                throw ProblemException(HttpStatus.BAD_REQUEST, "invalid_day", "The day is yyyy-MM-dd")
            }
        return verify(parsed)
    }

    fun verify(day: LocalDate): ChainReport {
        var prevHash = HashChain.GENESIS
        var count = 0L
        while (true) {
            val page = reader.page(day, count, pageSize)
            for (row in page) {
                val problem = problemOf(row, count + 1, prevHash)
                if (problem != null) return ChainReport(day, count, ok = false, lastHash = null, brokenAtSeq = row.seq, problem = problem)
                prevHash = row.hash
                count++
            }
            if (page.size < pageSize) break
        }
        return ChainReport(day, count, ok = true, lastHash = if (count == 0L) null else prevHash)
    }

    private fun problemOf(
        row: DecisionRecordEntity,
        expectedSeq: Long,
        prevHash: String,
    ): ChainProblem? =
        when {
            row.seq != expectedSeq -> ChainProblem.SEQ_GAP
            row.prevHash != prevHash -> ChainProblem.PREV_MISMATCH
            HashChain.hash(row.prevHash, mapper.toRecord(row)) != row.hash -> ChainProblem.HASH_MISMATCH
            else -> null
        }

    private companion object {
        const val DEFAULT_PAGE = 1000
    }
}
