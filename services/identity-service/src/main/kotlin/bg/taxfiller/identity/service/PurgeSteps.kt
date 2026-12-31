package bg.taxfiller.identity.service

import bg.taxfiller.identity.mapper.PurgeAuditMapper
import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionException
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID

/**
 * The one way a job deletes an account nobody asked to delete (V17, V49): through [AccountErasureService], the path of "Delete
 * my account" (`user.deleted`, every service erases), in a transaction of its own together with an audit record naming the
 * system. [bundle] names the job in that record and in the log.
 */
class PurgeSteps(
    private val erasureRows: AccountErasureRepository,
    private val erasure: AccountErasureService,
    private val audit: DecisionRecorder,
    transactions: PlatformTransactionManager,
    private val bundle: String,
) {
    private val log = LoggerFactory.getLogger(PurgeSteps::class.java)
    private val tx = TransactionTemplate(transactions)

    /** Deletes [userId] when [stillDue], asked inside the transaction (it takes the row lock), says so; else a skip. */
    fun delete(
        userId: UUID,
        now: Instant,
        stillDue: () -> Boolean,
    ): PurgeOutcome =
        attempt(userId) {
            if (!stillDue()) return@attempt PurgeOutcome.SKIPPED
            val account = erasureRows.find(userId) ?: return@attempt PurgeOutcome.SKIPPED
            erasure.erase(account, now)
            audit.record(PurgeAuditMapper.deletion(UUID.randomUUID(), userId, now, bundle))
            PurgeOutcome.DELETED
        }

    /** Runs [block] in a transaction of its own; a refusal of the erasure is a skip, a failed write a failure. */
    fun attempt(
        userId: UUID,
        block: () -> PurgeOutcome,
    ): PurgeOutcome =
        try {
            tx.execute { block() } ?: PurgeOutcome.FAILED
        } catch (e: ProblemException) {
            log.info("purge skipped bundle={} user={} code={}", bundle, userId, e.code)
            PurgeOutcome.SKIPPED
        } catch (e: DataAccessException) {
            failed(userId, e)
        } catch (e: TransactionException) {
            failed(userId, e)
        } catch (e: IllegalStateException) {
            // a decision record that could not be written (DecisionRecorder throws): nothing is deleted without its audit
            failed(userId, e)
        }

    private fun failed(
        userId: UUID,
        e: Exception,
    ): PurgeOutcome {
        log.warn("purge step failed bundle={} user={} error={}", bundle, userId, e.javaClass.simpleName)
        return PurgeOutcome.FAILED
    }
}
