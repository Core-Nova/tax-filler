package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.FirmPublicPageBody
import bg.taxfiller.practice.dto.FirmPublicPageUpdateRequest
import bg.taxfiller.practice.dto.MoneyData
import bg.taxfiller.practice.dto.PortalPoaBody
import bg.taxfiller.practice.dto.PublicFirmPageBody
import bg.taxfiller.practice.dto.PublicFirmServiceBody
import bg.taxfiller.practice.model.PortalPoa
import bg.taxfiller.practice.model.PublicFirmPage
import bg.taxfiller.practice.model.PublicPage

/** The public page (AF56) and the portal's powers of attorney (AF59) to and from their contract shapes. */
object PublicPageMapper {
    fun body(page: PublicPage): FirmPublicPageBody =
        FirmPublicPageBody(
            enabled = page.enabled,
            slug = page.slug,
            intro = page.intro,
            howItWorks = page.howItWorks,
            serviceIds = page.serviceIds,
            leadOwnerId = page.leadOwnerId,
            notifyMemberIds = page.notifyMemberIds,
            poaWithProposal = page.poaWithProposal,
            version = page.version,
            updatedAt = page.updatedAt,
        )

    /** The page a member sends; the version and time are the service's. */
    fun change(request: FirmPublicPageUpdateRequest): PublicPage =
        PublicPage(
            enabled = request.enabled == true,
            slug = request.slug,
            intro = request.intro.orEmpty(),
            howItWorks = request.howItWorks.orEmpty(),
            serviceIds = request.serviceIds.orEmpty(),
            leadOwnerId = request.leadOwnerId,
            notifyMemberIds = request.notifyMemberIds.orEmpty(),
            poaWithProposal = request.poaWithProposal == true,
            version = 0,
            updatedAt = null,
        )

    fun publicBody(view: PublicFirmPage): PublicFirmPageBody {
        val branding = view.branding
        return PublicFirmPageBody(
            firmId = view.firmId,
            name = branding?.displayName,
            logoUrl = branding?.logo?.let { "$BRANDING_PATH${view.firmId}" },
            accent = branding?.accent,
            intro = view.page.intro,
            howItWorks = view.page.howItWorks,
            services =
                view.services.map {
                    val fee = if (it.feeAmount != null && it.feeCurrency != null) MoneyData(it.feeAmount, it.feeCurrency) else null
                    PublicFirmServiceBody(it.key, it.name, it.description, it.recurrence, fee)
                },
            signUpOpen = view.signUpOpen,
            pageVersion = view.page.version,
        )
    }

    fun poa(poa: PortalPoa): PortalPoaBody =
        PortalPoaBody(
            id = poa.id,
            clientId = poa.clientId,
            entityId = poa.entityId,
            scope = poa.scope,
            holderKind = poa.holderKind,
            status = poa.status,
            documentId = poa.documentId,
            contentHash = poa.contentHash,
            signerName = poa.signerName,
            acceptedAt = poa.acceptedAt,
        )

    /** The tokenless branding read of the firm (AF27), which carries the logo. */
    private const val BRANDING_PATH = "/v1/public/branding/"
}
