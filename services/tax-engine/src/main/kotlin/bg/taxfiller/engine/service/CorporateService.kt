package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.CorporateLayoutResponse
import bg.taxfiller.engine.dto.CorporateResponse
import bg.taxfiller.engine.dto.CorporateReturnResponse
import bg.taxfiller.engine.mapper.CorporateMapper
import bg.taxfiller.engine.mapper.CorporateSource
import bg.taxfiller.engine.model.CorporateAdvancesComputed
import bg.taxfiller.engine.model.CorporateAdvancesInput
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSizeComputed
import bg.taxfiller.engine.model.CorporateSizeInput
import bg.taxfiller.engine.model.CorporateWithholdingComputed
import bg.taxfiller.engine.model.CorporateWithholdingInput
import bg.taxfiller.engine.rules.DueDates
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.corporate.CorporateAdvancesCalculator
import bg.taxfiller.engine.rules.corporate.CorporateReturnCalculator
import bg.taxfiller.engine.rules.corporate.CorporateSizeCalculator
import bg.taxfiller.engine.rules.corporate.CorporateWithholdingCalculator
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.stereotype.Service

/**
 * Company tax of a year (TX13): the return as a working paper, advance instalments, withholding tax and the size category. All rules are
 * the pack's (`rules/corporate`); [CorporateInputs] checks the request. Stateless: figures come with the call, are never stored and
 * never logged. It makes no file for the tax authority: the file's specification is not here.
 */
@Service
class CorporateService(
    private val packs: RulePacks,
) {
    fun layout(key: JurisdictionKey): CorporateLayoutResponse = CorporateMapper.layout(source(key))

    fun yearly(
        key: JurisdictionKey,
        input: CorporateReturnInput,
    ): CorporateReturnResponse {
        val source = source(key)
        CorporateInputs(source.pack).require(input)
        return CorporateMapper.yearly(input.entityKind, source, CorporateReturnCalculator(source.pack, dates(key)).compute(input))
    }

    fun advances(
        key: JurisdictionKey,
        input: CorporateAdvancesInput,
    ): CorporateResponse<CorporateAdvancesComputed> {
        val source = source(key)
        CorporateInputs(source.pack).require(input)
        val computed = CorporateAdvancesCalculator(source.pack, dates(key)).compute(input)
        return CorporateMapper.result(source, computed.topics, computed)
    }

    fun withholding(
        key: JurisdictionKey,
        input: CorporateWithholdingInput,
    ): CorporateResponse<CorporateWithholdingComputed> {
        val source = source(key)
        CorporateInputs(source.pack).require(input)
        val computed = CorporateWithholdingCalculator(source.pack, dates(key)).compute(input)
        return CorporateMapper.result(source, computed.topics, computed)
    }

    fun size(
        key: JurisdictionKey,
        input: CorporateSizeInput,
    ): CorporateResponse<CorporateSizeComputed> {
        val source = source(key)
        CorporateInputs(source.pack).require(input)
        val computed = CorporateSizeCalculator(source.pack).compute(input)
        return CorporateMapper.result(source, computed.topics, computed)
    }

    private fun source(key: JurisdictionKey): CorporateSource {
        val pack = packs.corporate(key)
        return CorporateSource(packs.header(key).version, packs.checksum(key), pack)
    }

    private fun dates(key: JurisdictionKey) = DueDates(packs.deadlines(key), packs.holidays(key))
}
