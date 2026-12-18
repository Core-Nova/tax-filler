package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.LocalDate
import java.util.UUID

/** One line of a request as its client sees it (`GET /v1/portal/requests`): what to send and whether a file is in. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalRequestLine(
    val id: UUID,
    val title: String,
    val kind: String? = null,
    val period: String? = null,
    val note: String? = null,
    val required: Boolean,
    val received: Boolean,
)

/** How many of the required lines have a file. */
data class PortalProgress(
    val received: Int,
    val required: Int,
)

/** A document request of a client group the contact may upload for: `status` is `sent`, `viewed`, `partial` or `complete`. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalRequest(
    val id: UUID,
    val clientId: UUID,
    val title: String?,
    val status: String,
    val due: LocalDate?,
    val progress: PortalProgress,
    val lines: List<PortalRequestLine>,
)

/** `GET /v1/portal/requests`. */
data class PortalRequestList(
    val items: List<PortalRequest>,
)
