package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.FieldCipherException
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DetailsDocument
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.SpouseDetails
import bg.taxfiller.filing.model.TaxpayerDetails
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Seals and opens the personal data between a stored row and the details model. Since CY10 they are one sealed details
 * document ([DetailsDocument], `details_enc`, with the version of its schema); a read takes them from it. For one release
 * they are also written to their own sealed columns (the children as one JSON array, the spouse and the repaired home as
 * one JSON object each), and a row without a document (written by a pod of the previous release) is read from them.
 */
@Component
class TaxpayerDetailsMapper(
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    fun toModel(row: TaxpayerDetailsRow): TaxpayerDetails {
        val sealed = row.document?.let { openDocument(row.caseId, it) } ?: fromColumns(row)
        return TaxpayerDetails(
            firstName = row.firstName,
            middleName = row.middleName,
            lastName = row.lastName,
            egn = sealed.egn,
            iban = sealed.iban,
            address = sealed.address,
            phone = row.phone,
            email = row.email,
            details = row.details,
            taxResidence = sealed.taxResidence ?: row.taxResidence,
            children = sealed.children,
            spouse = sealed.spouse,
            repairedHome = sealed.repairedHome,
        )
    }

    fun toRow(
        caseId: UUID,
        details: TaxpayerDetails,
        updatedBy: UUID,
    ): TaxpayerDetailsRow =
        TaxpayerDetailsRow(
            caseId = caseId,
            firstName = details.firstName,
            middleName = details.middleName,
            lastName = details.lastName,
            egn = details.egn?.let { cipher.encrypt(it, caseId, EGN) },
            iban = details.iban?.let { cipher.encrypt(it, caseId, IBAN) },
            address = details.address?.let { cipher.encrypt(it, caseId, ADDRESS) },
            phone = details.phone,
            email = details.email,
            details = details.details,
            updatedBy = updatedBy,
            taxResidence = details.taxResidence,
            children = details.children.takeIf { it.isNotEmpty() }?.let { cipher.encrypt(json.writeValueAsString(it), caseId, CHILDREN) },
            spouse = details.spouse?.let { cipher.encrypt(json.writeValueAsString(it), caseId, SPOUSE) },
            repairedHome = details.repairedHome?.let { cipher.encrypt(json.writeValueAsString(it), caseId, REPAIRED_HOME) },
            document = sealDocument(caseId, documentOf(details)),
            documentSchema = DetailsDocument.CURRENT_SCHEMA,
        )

    /**
     * The sealed document of a row written before CY10 (or by the previous release): its columns opened and sealed again
     * as one document. Used by the migration that fills `details_enc` (`DetailsDocumentMigration`).
     */
    fun documentFromColumns(row: TaxpayerDetailsRow): EncryptedValue = sealDocument(row.caseId, fromColumns(row))

    private fun documentOf(details: TaxpayerDetails): DetailsDocument =
        DetailsDocument(
            egn = details.egn,
            iban = details.iban,
            address = details.address,
            taxResidence = details.taxResidence,
            children = details.children,
            spouse = details.spouse,
            repairedHome = details.repairedHome,
        )

    private fun fromColumns(row: TaxpayerDetailsRow): DetailsDocument =
        DetailsDocument(
            egn = row.egn?.let { cipher.decrypt(it, row.caseId, EGN) },
            iban = row.iban?.let { cipher.decrypt(it, row.caseId, IBAN) },
            address = row.address?.let { cipher.decrypt(it, row.caseId, ADDRESS) },
            taxResidence = row.taxResidence,
            children = row.children?.let { json.readValue(cipher.decrypt(it, row.caseId, CHILDREN), CHILD_LIST) }.orEmpty(),
            spouse = row.spouse?.let { json.readValue(cipher.decrypt(it, row.caseId, SPOUSE), SpouseDetails::class.java) },
            repairedHome = row.repairedHome?.let { json.readValue(cipher.decrypt(it, row.caseId, REPAIRED_HOME), HomeAddress::class.java) },
        )

    private fun sealDocument(
        caseId: UUID,
        document: DetailsDocument,
    ): EncryptedValue = cipher.encrypt(json.writeValueAsString(document), caseId, DOCUMENT)

    /** Opens the document and upgrades one of an older schema version; one of a newer version than this release knows fails. */
    private fun openDocument(
        caseId: UUID,
        sealed: EncryptedValue,
    ): DetailsDocument {
        val node = json.readTree(cipher.decrypt(sealed, caseId, DOCUMENT)) as? ObjectNode ?: throw FieldCipherException(UNREADABLE)
        val version = node.path(SCHEMA_VERSION).asInt(0)
        if (version !in 1..DetailsDocument.CURRENT_SCHEMA) throw FieldCipherException("details document of schema version $version")
        return json.treeToValue(upgrade(node, version), DetailsDocument::class.java)
    }

    /**
     * Brings a document of schema [from] to [DetailsDocument.CURRENT_SCHEMA], one version at a time. Version 1 is the
     * first: there is nothing to upgrade yet. A new schema version adds its step here (rename or reshape keys).
     */
    private fun upgrade(
        node: ObjectNode,
        @Suppress("UNUSED_PARAMETER") from: Int,
    ): ObjectNode = node.put(SCHEMA_VERSION, DetailsDocument.CURRENT_SCHEMA)

    /** The column names are part of the associated data: renaming one makes its stored values unreadable. */
    private companion object {
        const val EGN = "egn_enc"
        const val IBAN = "iban_enc"
        const val ADDRESS = "address_enc"
        const val CHILDREN = "children_enc"
        const val SPOUSE = "spouse_enc"
        const val REPAIRED_HOME = "repaired_home_enc"
        const val DOCUMENT = "details_enc"
        const val SCHEMA_VERSION = "schemaVersion"
        const val UNREADABLE = "the details document is not readable"
        val CHILD_LIST = object : TypeReference<List<ChildDetails>>() {}
    }
}
