package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpStatus
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.time.format.DateTimeParseException

/**
 * One call to tax-engine with the caller's token, for VAT and payroll alike. A refusal carries tax-engine's own code; no
 * answer in time, or one that is not of the contract's shape, is [EngineUnavailableException]. Nothing of a request or
 * an answer is logged: both hold names and identifiers. [blocked] reads a refusal that is an outcome of its own.
 */
class EngineCalls(
    private val tokens: BearerTokenSource,
    private val json: ObjectMapper,
    private val metrics: AccountingMetrics,
    private val blocked: (code: String, problem: JsonNode) -> ProblemException? = { _, _ -> null },
) {
    fun <T> call(
        operation: String,
        ask: (String) -> T,
    ): T {
        val token = tokens.current() ?: throw EngineUnavailableException()
        return try {
            ask(token).also { metrics.engineCall(operation, "ok") }
        } catch (e: HttpClientErrorException) {
            throw refused(operation, e)
        } catch (e: RestClientException) {
            throw unavailable(operation, e)
        } catch (e: IllegalArgumentException) {
            throw unavailable(operation, e)
        } catch (e: DateTimeParseException) {
            throw unavailable(operation, e)
        }
    }

    private fun unavailable(
        operation: String,
        cause: Exception,
    ): EngineUnavailableException {
        metrics.engineCall(operation, "unavailable")
        return EngineUnavailableException(cause)
    }

    /** A 4xx: blocked findings, a refused request with its code, or (no code, 401, 403) a set-up that is wrong. */
    private fun refused(
        operation: String,
        e: HttpClientErrorException,
    ): RuntimeException {
        val problem = runCatching { json.readTree(e.responseBodyAsByteArray) }.getOrNull()
        val code = problem?.path("code")?.asText().orEmpty()
        val outcome = problem?.let { blocked(code, it) }
        if (outcome != null) {
            metrics.engineCall(operation, "blocked")
            return outcome
        }
        if (e.statusCode in NOT_A_REFUSAL || !CODE.matches(code)) return unavailable(operation, e)
        metrics.engineCall(operation, "refused")
        return EngineRefusedException(code)
    }

    private companion object {
        val CODE = Regex("^[a-z][a-z0-9_]{1,60}$")
        val NOT_A_REFUSAL = setOf(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN, HttpStatus.REQUEST_TIMEOUT, HttpStatus.TOO_MANY_REQUESTS)
    }
}
