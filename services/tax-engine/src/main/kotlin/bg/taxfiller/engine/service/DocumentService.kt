package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.RequiredDocumentsRequest
import bg.taxfiller.engine.rules.DocumentFields
import bg.taxfiller.engine.rules.RequiredDocuments
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service

/** Which documents a return needs and what the fields of each mean, from the pack's `documents.yaml`. Stateless. */
@Service
class DocumentService(
    private val packs: RulePacks,
) {
    fun required(
        key: JurisdictionKey,
        body: RequiredDocumentsRequest,
    ): RequiredDocuments = RequiredDocuments(packs.documents(key).required(body.answers, key.taxYear))

    fun fields(
        key: JurisdictionKey,
        docType: String,
    ): DocumentFields = packs.documents(key).fieldsOf(docType) ?: throw NotFoundException("document_type_unknown")
}
