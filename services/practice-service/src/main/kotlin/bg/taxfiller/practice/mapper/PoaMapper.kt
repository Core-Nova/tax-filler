package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.ApprovePoaRequest
import bg.taxfiller.practice.dto.PoaApprovalBody
import bg.taxfiller.practice.dto.PoaCopyBody
import bg.taxfiller.practice.dto.PoaTextBody
import bg.taxfiller.practice.dto.PoaTextViewBody
import bg.taxfiller.practice.dto.PortalPoaBody
import bg.taxfiller.practice.model.PoaApprovalView
import bg.taxfiller.practice.model.PoaApproveCommand
import bg.taxfiller.practice.model.PoaCopy
import bg.taxfiller.practice.model.PoaText
import bg.taxfiller.practice.model.PoaTextView
import bg.taxfiller.practice.model.PortalPoa

/** The full text of powers of attorney and their approvals (V45) to and from their contract shapes. */
object PoaMapper {
    fun command(request: ApprovePoaRequest): PoaApproveCommand =
        PoaApproveCommand(request.signerName, request.consent, request.contentHash, request.ipHash)

    fun portal(poa: PortalPoa): PortalPoaBody =
        PortalPoaBody(
            id = poa.id,
            clientId = poa.clientId,
            entityId = poa.entityId,
            scope = poa.scope,
            holderKind = poa.holderKind,
            status = poa.status,
            documentId = poa.documentId,
            text = poa.text?.let(::text),
            contentHash = poa.text?.hash,
            approval = poa.approval?.let(::approval),
            withdrawnAt = poa.withdrawnAt,
            canApprove = poa.canApprove,
            canWithdraw = poa.canWithdraw,
        )

    fun copy(copy: PoaCopy): PoaCopyBody =
        PoaCopyBody(copy.poaId, copy.fileName, PLAIN_TEXT, copy.document, copy.contentHash, copy.approvedAt, copy.withdrawnAt)

    fun view(view: PoaTextView): PoaTextViewBody =
        PoaTextViewBody(view.poaId, view.text?.let(::text), view.text?.hash, view.missing, view.approval?.let(::approval))

    private fun text(text: PoaText): PoaTextBody = PoaTextBody(text.version, BULGARIAN, text.bg, text.en)

    private fun approval(view: PoaApprovalView): PoaApprovalBody =
        PoaApprovalBody(view.signerName, view.approvedAt, view.withFullText, view.textVersion, view.contentHash, view.current)

    private const val BULGARIAN = "bg"
    private const val PLAIN_TEXT = "text/plain; charset=utf-8"
}
