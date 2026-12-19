package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.PhoneCodeSentDto
import bg.taxfiller.identity.dto.PhoneStatusDto
import bg.taxfiller.identity.model.PhoneCodeSent
import bg.taxfiller.identity.model.PhoneStatus
import org.springframework.stereotype.Component

/** Pure conversion of the phone models (AF21) to their public shapes. */
@Component
class PhoneMapper {
    fun toDto(status: PhoneStatus) = PhoneStatusDto(status.number, status.verifiedAt != null, status.verifiedAt, status.codeExpiresAt)

    fun toDto(sent: PhoneCodeSent) = PhoneCodeSentDto(sent.expiresAt, sent.resendAfter)
}
