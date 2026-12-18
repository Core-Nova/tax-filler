package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude

/** `InboxSettings`: how many hours a first reply to a new item may take (1 to 720); null: no first-reply time. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class InboxSettingsBody(
    val firstReplyHours: Int? = null,
)
