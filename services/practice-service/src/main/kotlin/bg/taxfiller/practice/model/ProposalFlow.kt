package bg.taxfiller.practice.model

import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import java.time.Instant
import java.util.UUID

/** What the client typed when accepting online (AF32): the name as the signature, the tick, the text version it saw and a hash of its address. */
data class AcceptCommand(
    val signerName: String?,
    val consent: Boolean?,
    val contentHash: String?,
    val ipHash: String?,
    /** V44: what a private person sends with it. */
    val consumer: ConsumerAcceptance = ConsumerAcceptance(null, null, null),
)

/** A proposal as a client's portal contact sees it: the data of the record without internal fields, and how it ended. */
data class PortalProposal(
    val id: UUID,
    val clientId: UUID,
    val status: String,
    val data: JsonNode,
    val acceptedAt: Instant?,
    val signerName: String?,
    /** Whether the client may still accept or decline (out for signature, valid today). */
    val open: Boolean,
    /** V44: the information for a private person and, once accepted, the contract; null for every other client. */
    val consumer: ConsumerView? = null,
)

/** 409 `proposal_expired`: the validity date has passed; the firm must send a new one. */
class ProposalExpiredException : ProblemException(HttpStatus.CONFLICT, "proposal_expired", "The proposal is no longer valid")

/** 409 `content_changed`: the text the client accepted is not the one now stored (the hash differs); reload and read again. */
class ProposalContentChangedException : ProblemException(HttpStatus.CONFLICT, "content_changed", "The proposal changed; read it again")

/** 409 `content_changed`: the text of the power of attorney the client read is not the one it has now (V45); read it again. */
class ContentChangedException : ProblemException(HttpStatus.CONFLICT, "content_changed", "The text changed; read it again")
