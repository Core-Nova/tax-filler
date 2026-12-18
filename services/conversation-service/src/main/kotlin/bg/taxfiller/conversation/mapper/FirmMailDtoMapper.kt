package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.dto.DomainRecordBody
import bg.taxfiller.conversation.dto.FirmMailSettingsBody
import bg.taxfiller.conversation.model.FirmMailSettings
import bg.taxfiller.conversation.model.FirmMailView

/** The firm's mail settings (AF14) as the contract's `FirmMailSettings`. */
object FirmMailDtoMapper {
    fun toBody(view: FirmMailView): FirmMailSettingsBody {
        val s = view.settings
        return FirmMailSettingsBody(
            configured = s != null,
            localPart = s?.localPart,
            displayName = s?.displayName,
            address = view.address,
            fromAddress = view.fromAddress,
            mailboxId = s?.mailboxId,
            customDomain = s?.customDomain,
            customLocalPart = s?.customLocalPart,
            domainStatus = s?.domainStatus ?: FirmMailSettings.NONE,
            records = view.records.map { DomainRecordBody(it.purpose, it.type, it.name, it.value, it.found) },
            checkedAt = s?.checkedAt,
            verifiedAt = s?.verifiedAt,
            updatedAt = s?.updatedAt,
        )
    }
}
