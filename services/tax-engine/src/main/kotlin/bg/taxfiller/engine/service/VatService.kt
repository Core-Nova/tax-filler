package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.VatFileResponse
import bg.taxfiller.engine.dto.VatFilesResponse
import bg.taxfiller.engine.dto.VatLayoutResponse
import bg.taxfiller.engine.dto.VatProposalResponse
import bg.taxfiller.engine.dto.VatReadResponse
import bg.taxfiller.engine.dto.VatReturnResponse
import bg.taxfiller.engine.mapper.VatMapper
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatPostingRequest
import bg.taxfiller.engine.model.VatReadRequest
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.vat.HomeIdentifierCheck
import bg.taxfiller.engine.rules.vat.VatCalculation
import bg.taxfiller.engine.rules.vat.VatCalculator
import bg.taxfiller.engine.rules.vat.VatFileBytes
import bg.taxfiller.engine.rules.vat.VatFileContent
import bg.taxfiller.engine.rules.vat.VatFileReader
import bg.taxfiller.engine.rules.vat.VatFileWriter
import bg.taxfiller.engine.rules.vat.VatPack
import bg.taxfiller.engine.rules.vat.VatPostingProposer
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.security.MessageDigest
import java.time.YearMonth
import java.util.Base64
import java.util.HexFormat

/**
 * VAT of one month (TX10): the return, its files, reading files of other programs, and the ledger rows of a document. All
 * rules are the pack's (`rules/vat`); this class checks the request, picks the pack and builds the answers. Stateless: ledgers
 * and names come with the call, are never stored and never logged. Filing stays with the person.
 */
@Service
class VatService(
    private val packs: RulePacks,
    private val registry: JurisdictionRegistry,
) {
    fun layout(key: JurisdictionKey): VatLayoutResponse =
        VatMapper.layout(key.taxYear, packs.header(key).version, packs.checksum(key), packs.vat(key))

    fun compute(
        key: JurisdictionKey,
        input: VatReturnInput,
    ): VatReturnResponse {
        val pack = packs.vat(key)
        val calculation = calculate(key, pack, input)
        return VatMapper.vatReturn(input.period, packs.header(key).version, packs.checksum(key), pack, calculation.computed)
    }

    /** The files; 422 `vat_return_blocked` with the findings when the tax authority would refuse them. */
    fun files(
        key: JurisdictionKey,
        input: VatReturnInput,
    ): VatFilesResponse {
        val pack = packs.vat(key)
        val calculation = calculate(key, pack, input)
        val findings = calculation.computed.findings
        if (calculation.computed.blocked) {
            throw ProblemException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                "vat_return_blocked",
                "The month has blocking findings",
                extensions =
                    mapOf(
                        "findings" to findings,
                    ),
            )
        }
        val files = VatFileWriter(pack).write(calculation.checked).map(::fileOf)
        return VatFilesResponse(input.period, packs.header(key).version, packs.checksum(key), files, findings)
    }

    fun read(
        key: JurisdictionKey,
        request: VatReadRequest,
    ): VatReadResponse {
        val pack = packs.vat(key)
        val files = request.files.map { contentOf(pack, it.name) to decode(it.contentBase64) }
        if (files.isEmpty() ||
            files.map { it.first }.distinct().size != files.size
        ) {
            throw badRequest("vat_file_unknown", "Each file once, at least one")
        }
        if (files.sumOf { it.second.size } > MAX_FILE_BYTES) throw tooLarge()
        val read = VatFileReader(pack, VatCalculator(pack, identifiers(key))).read(files.toMap())
        return VatMapper.read(pack, read)
    }

    fun propose(
        key: JurisdictionKey,
        request: VatPostingRequest,
    ): VatProposalResponse {
        val pack = packs.vat(key)
        if (request.lines.isEmpty()) throw badRequest("invalid_request", "The document has no lines")
        val proposal = VatPostingProposer(pack, identifiers(key)).propose(request)
        return VatMapper.proposal(packs.header(key).version, packs.checksum(key), pack, proposal)
    }

    private fun calculate(
        key: JurisdictionKey,
        pack: VatPack,
        input: VatReturnInput,
    ): VatCalculation {
        val period =
            runCatching { YearMonth.parse(input.period) }.getOrNull() ?: throw badRequest("vat_period_invalid", "The period is not YYYY-MM")
        if (period.year != key.taxYear) throw badRequest("vat_period_outside_year", "The period is not in the year of the path")
        val otherPeriods = input.vies.orEmpty().mapNotNull { it.period } + input.callOff.mapNotNull { it.period }
        if (otherPeriods.any {
                runCatching {
                    YearMonth.parse(
                        it,
                    )
                }.isFailure
            }
        ) {
            throw badRequest("vat_period_invalid", "A period is not YYYY-MM")
        }
        requireCredits(input, period)
        if (VatLedgerName.entries.sumOf { input.rows(it).size } + input.earlierDocuments.size > MAX_ROWS) throw tooLarge()
        return VatCalculator(pack, identifiers(key)).compute(input)
    }

    /** An open credit is of an earlier month, each month once, and not negative. */
    private fun requireCredits(
        input: VatReturnInput,
        period: YearMonth,
    ) {
        val credits = input.options.openCredits
        val months = credits.map { runCatching { YearMonth.parse(it.period) }.getOrNull() }
        val wrongMonth = months.any { it == null || it >= period } || months.distinct().size != months.size
        if (wrongMonth || credits.any { it.amount.signum() < 0 }) {
            throw badRequest("vat_credit_invalid", "An open credit is not of an earlier month, is there twice or is negative")
        }
    }

    private fun contentOf(
        pack: VatPack,
        name: String,
    ): VatFileContent =
        pack.files.files
            .firstOrNull { it.name.equals(name.substringAfterLast('/').substringAfterLast('\\'), ignoreCase = true) }
            ?.content ?: throw badRequest("vat_file_unknown", "Not one of the four files")

    private fun decode(base64: String): ByteArray {
        if (base64.length > MAX_FILE_BYTES / BASE64_BYTES * BASE64_CHARS + BASE64_CHARS) throw tooLarge()
        return try {
            Base64.getDecoder().decode(base64)
        } catch (_: IllegalArgumentException) {
            throw badRequest("vat_file_unreadable", "The content is not base64")
        }
    }

    private fun fileOf(file: VatFileBytes): VatFileResponse =
        VatFileResponse(
            name = file.name,
            records = file.records,
            sizeBytes = file.content.size,
            sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(file.content)),
            contentBase64 = Base64.getEncoder().encodeToString(file.content),
        )

    /** The country's own schemes for a person or a company; a country without an adapter here has none to check with. */
    private fun identifiers(key: JurisdictionKey): HomeIdentifierCheck {
        val kinds = listOf(IdentifierKind.COMPANY_ID, IdentifierKind.PERSONAL_ID)
        val schemes = kinds.flatMap { registry.identifierValidators(key.country, it) }
        if (schemes.isEmpty()) return HomeIdentifierCheck { true }
        return HomeIdentifierCheck { number -> schemes.any { it.check(number) is IdentifierCheck.Valid } }
    }

    private fun badRequest(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    private fun tooLarge() = ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, "vat_input_too_large", "Too many rows or bytes for one month")

    private companion object {
        const val MAX_FILE_BYTES = 8 * 1024 * 1024
        const val MAX_ROWS = 100_000
        const val BASE64_BYTES = 3
        const val BASE64_CHARS = 4
    }
}
