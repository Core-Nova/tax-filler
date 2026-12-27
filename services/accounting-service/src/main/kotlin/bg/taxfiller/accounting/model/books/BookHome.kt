package bg.taxfiller.accounting.model.books

import java.util.UUID

/** The company whose books are kept: its firm, client group and entity. */
data class BookHome(
    val firmId: UUID,
    val clientId: UUID,
    val entityId: UUID,
)
