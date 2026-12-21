package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.DetailFieldItem
import bg.taxfiller.engine.dto.PackDetailsResponse
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import org.yaml.snakeyaml.Yaml
import java.util.concurrent.ConcurrentHashMap

/**
 * The details schema of a pack (`details.yaml`, CY10): which personal details a return of the jurisdiction asks for,
 * with neutral types and the country's hooks, read country-neutrally. A pack is immutable, so each schema is parsed once
 * (by checksum). A pack without the file is 404 `details_not_defined`. Stores and reads no user data.
 */
@Service
class PackDetailsService(
    private val packs: RulePacks,
) {
    private val schemas = ConcurrentHashMap<String, DetailsSchema>()

    fun details(key: JurisdictionKey): PackDetailsResponse {
        val pack = packs.jurisdictionPack(key)
        val schema = schemas.computeIfAbsent(pack.checksum) { parse(pack.read(DetailsSchema.FILE)) }
        return PackDetailsResponse(
            country = key.country.value,
            taxYear = key.taxYear,
            packVersion = pack.header.version,
            schemaVersion = schema.schemaVersion,
            fields = schema.fields.map(::itemOf),
        )
    }

    private fun parse(bytes: ByteArray?): DetailsSchema {
        if (bytes == null) throw NotFoundException("details_not_defined")
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8))
        require(root is Map<*, *>) { "${DetailsSchema.FILE} must be a map" }
        return DetailsSchema.fromMap(root)
    }

    private fun itemOf(field: DetailField): DetailFieldItem =
        DetailFieldItem(
            key = field.key,
            type = field.type.id,
            required = field.required,
            requiredWhen = field.requiredWhen,
            identifier = field.identifier?.fieldType,
            validator = field.validator,
            options = field.options.takeIf { it.isNotEmpty() },
            pattern = field.pattern,
            maxLength = field.maxLength,
            maxItems = field.maxItems,
            sealed = field.sealed,
            fields = field.fields.takeIf { it.isNotEmpty() }?.map(::itemOf),
            dataCategory = field.dataCategory?.id,
        )
}
