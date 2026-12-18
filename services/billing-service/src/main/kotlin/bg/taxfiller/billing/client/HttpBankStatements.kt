package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.DocumentUnavailableException
import bg.taxfiller.billing.model.StatementLine
import bg.taxfiller.billing.model.StatementSource
import bg.taxfiller.contracts.document.FileStatement
import bg.taxfiller.contracts.document.FileStatementApi
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [StatementSource] over document-service's own read route (`GET /v1/files/{fileId}/statement`, the generated
 * [FileStatementApi], call map `billing-bank-statement`) with the caller's token forwarded, so document-service decides
 * with its own rules (`client.read`, flags, the bin). 401, 403 and 404, no token and an answer not of the contract's
 * shape mean not readable; any other failure is 503 `document_unavailable`. An amount that is not a decimal drops the
 * line. Nothing of the answer is logged or kept here: the matcher reads the lines in memory.
 */
class HttpBankStatements(
    private val documents: FileStatementApi,
) : StatementSource {
    override fun lines(
        documentId: UUID,
        bearerToken: String?,
    ): List<StatementLine>? {
        if (bearerToken == null) return null
        val statement =
            try {
                documents.fileStatement(documentId, bearerToken)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode.value() in REFUSED) return null
                throw DocumentUnavailableException()
            } catch (e: RestClientException) {
                val noAnswerOfShape = e.javaClass == RestClientException::class.java || e.cause is HttpMessageNotReadableException
                if (noAnswerOfShape) return null
                throw DocumentUnavailableException()
            }
        return linesOf(statement)
    }

    private fun linesOf(file: FileStatement): List<StatementLine> =
        file.statements.flatMapIndexed { s, statement ->
            statement.transactions.mapIndexedNotNull { t, entry ->
                entry.amount.toBigDecimalOrNull()?.let { amount ->
                    StatementLine(s + 1, t + 1, amount, entry.currency, entry.bookingDate, entry.reference, entry.counterpartyName)
                }
            }
        }

    private companion object {
        val REFUSED = setOf(401, 403, 404)
    }
}
