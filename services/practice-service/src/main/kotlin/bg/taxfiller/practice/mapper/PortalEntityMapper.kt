package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.PortalEntityData
import bg.taxfiller.practice.model.StoredRecord

/** An entity as its portal contact reads it: name and kind only, never the firm's own fields. */
class PortalEntityMapper {
    fun map(entity: StoredRecord): PortalEntityData =
        PortalEntityData(
            id = entity.id,
            clientId = entity.clientId,
            name = entity.data.path("name").asText(),
            kind = entity.data.path("entityKind").asText(),
        )
}
