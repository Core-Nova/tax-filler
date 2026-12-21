// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.time.Instant
import java.util.UUID

// Not generated (implement these by hand):
//   GET /dev/templates (listDevTemplates): outside /v1 (framework or @Unversioned)
//   GET /dev/templates/{name}/{locale} (previewDevTemplate): outside /v1 (framework or @Unversioned)
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `GET /v1/admin/templates` of notification-service (`adminListTemplates`). */
interface AdminListTemplatesEndpoint {
    @GetMapping("/admin/templates")
    fun adminListTemplates(): AdminTemplateList
}

/** `GET /v1/admin/templates/{name}/{locale}` of notification-service (`adminPreviewTemplate`). */
interface AdminPreviewTemplateEndpoint {
    @GetMapping("/admin/templates/{name}/{locale}")
    fun adminPreviewTemplate(
        @PathVariable("name") name: String,
        @PathVariable("locale") locale: String,
    ): AdminTemplatePreview
}

/** `POST /v1/admin/templates/{name}/{locale}/test-send` of notification-service (`adminTestSendTemplate`). */
interface AdminTestSendTemplateEndpoint {
    @PostMapping("/admin/templates/{name}/{locale}/test-send")
    fun adminTestSendTemplate(
        @PathVariable("name") name: String,
        @PathVariable("locale") locale: String,
    ): AdminTestSend
}

/** `GET /v1/users/me/export` of notification-service (`exportMyMessages`). */
interface ExportMyMessagesEndpoint {
    @GetMapping("/users/me/export")
    fun exportMyMessages(): MessageExport
}

/** `GET /v1/email-preferences` of notification-service (`getEmailPreferences`). */
interface GetEmailPreferencesEndpoint {
    @GetMapping("/email-preferences")
    fun getEmailPreferences(): EmailPreferences
}

/** `GET /v1/notifications/preferences/texts` of notification-service (`getMyTextSettings`). */
interface GetMyTextSettingsEndpoint {
    @GetMapping("/notifications/preferences/texts")
    fun getMyTextSettings(): TextSettings
}

/** `GET /v1/notifications/controls` of notification-service (`getNotificationControls`). */
interface GetNotificationControlsEndpoint {
    @GetMapping("/notifications/controls")
    fun getNotificationControls(): Controls
}

/** `GET /v1/notifications/firm-defaults` of notification-service (`getNotificationFirmDefaults`). */
interface GetNotificationFirmDefaultsEndpoint {
    @GetMapping("/notifications/firm-defaults")
    fun getNotificationFirmDefaults(): FirmDefaults
}

/** `GET /v1/notifications/preferences` of notification-service (`getNotificationPreferences`). */
interface GetNotificationPreferencesEndpoint {
    @GetMapping("/notifications/preferences")
    fun getNotificationPreferences(): Preferences
}

/** `GET /v1/notifications/text-costs` of notification-service (`getNotificationTextCosts`). */
interface GetNotificationTextCostsEndpoint {
    @GetMapping("/notifications/text-costs")
    fun getNotificationTextCosts(
        @RequestParam("month", required = false) month: String?,
    ): TextCosts
}

/** `GET /v1/notifications/catalogue` of notification-service (`listNotificationCatalogue`). */
interface ListNotificationCatalogueEndpoint {
    @GetMapping("/notifications/catalogue")
    fun listNotificationCatalogue(
        @RequestParam("audience") audience: String,
        @RequestParam("locale", required = false) locale: String?,
    ): NoticeCatalogue
}

/** `GET /v1/notifications/devices` of notification-service (`listNotificationDevices`). */
interface ListNotificationDevicesEndpoint {
    @GetMapping("/notifications/devices")
    fun listNotificationDevices(): DeviceList
}

/** `GET /v1/notifications/inbox` of notification-service (`listNotificationInbox`). */
interface ListNotificationInboxEndpoint {
    @GetMapping("/notifications/inbox")
    fun listNotificationInbox(
        @RequestParam("limit", required = false) limit: Int?,
    ): Inbox
}

/** `GET /v1/notifications/sent` of notification-service (`listSentNotifications`). */
interface ListSentNotificationsEndpoint {
    @GetMapping("/notifications/sent")
    fun listSentNotifications(
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("before", required = false) before: Instant?,
    ): SentList
}

/** `POST /v1/notifications/inbox/{id}/read` of notification-service (`markNotificationRead`). */
interface MarkNotificationReadEndpoint {
    @PostMapping("/notifications/inbox/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun markNotificationRead(
        @PathVariable("id") id: UUID,
    )
}

/** `PUT /v1/notifications/controls/mutes` of notification-service (`muteNotificationSource`). */
interface MuteNotificationSourceEndpoint {
    @PutMapping("/notifications/controls/mutes")
    fun muteNotificationSource(
        @RequestBody request: MuteRequest,
    ): Controls
}

/** `POST /v1/webhooks/email-events` of notification-service (`receiveEmailEvent`). */
interface ReceiveEmailEventEndpoint {
    @PostMapping("/webhooks/email-events")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun receiveEmailEvent(
        @RequestBody request: EmailEvent,
        @RequestHeader("X-Signature") xSignature: String,
        @RequestHeader("X-Timestamp") xTimestamp: Instant,
    )
}

/** `POST /v1/webhooks/text-events` of notification-service (`receiveTextEvent`). */
interface ReceiveTextEventEndpoint {
    @PostMapping("/webhooks/text-events")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun receiveTextEvent(
        @RequestBody request: TextEvent,
        @RequestHeader("X-Signature") xSignature: String,
        @RequestHeader("X-Timestamp") xTimestamp: Instant,
    )
}

/** `POST /v1/notifications/devices` of notification-service (`registerNotificationDevice`). */
interface RegisterNotificationDeviceEndpoint {
    @PostMapping("/notifications/devices")
    fun registerNotificationDevice(
        @RequestBody request: DeviceRegistration,
    ): ResponseEntity<Device>
}

/** `DELETE /v1/notifications/devices/{id}` of notification-service (`removeNotificationDevice`). */
interface RemoveNotificationDeviceEndpoint {
    @DeleteMapping("/notifications/devices/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeNotificationDevice(
        @PathVariable("id") id: UUID,
    )
}

/** `PUT /v1/notifications/controls/urgent-only` of notification-service (`setNotificationUrgentOnly`). */
interface SetNotificationUrgentOnlyEndpoint {
    @PutMapping("/notifications/controls/urgent-only")
    fun setNotificationUrgentOnly(
        @RequestBody request: UrgentOnly,
    ): Controls
}

/** `DELETE /v1/notifications/controls/mutes/{kind}/{sourceId}` of notification-service (`unmuteNotificationSource`). */
interface UnmuteNotificationSourceEndpoint {
    @DeleteMapping("/notifications/controls/mutes/{kind}/{sourceId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unmuteNotificationSource(
        @PathVariable("kind") kind: String,
        @PathVariable("sourceId") sourceId: UUID,
    )
}

/** `POST /v1/email/unsubscribe/{token}` of notification-service (`unsubscribe`). */
interface UnsubscribeEndpoint {
    @PostMapping("/email/unsubscribe/{token}")
    fun unsubscribe(
        @PathVariable("token") token: String,
    ): Unsubscribe
}

/** `PUT /v1/email-preferences` of notification-service (`updateEmailPreferences`). */
interface UpdateEmailPreferencesEndpoint {
    @PutMapping("/email-preferences")
    fun updateEmailPreferences(
        @RequestBody request: EmailPreferencesUpdate,
    ): EmailPreferences
}

/** `PUT /v1/notifications/preferences/texts` of notification-service (`updateMyTextSettings`). */
interface UpdateMyTextSettingsEndpoint {
    @PutMapping("/notifications/preferences/texts")
    fun updateMyTextSettings(
        @RequestBody request: TextSettingsUpdate,
    ): TextSettings
}

/** `PUT /v1/notifications/firm-defaults` of notification-service (`updateNotificationFirmDefaults`). */
interface UpdateNotificationFirmDefaultsEndpoint {
    @PutMapping("/notifications/firm-defaults")
    fun updateNotificationFirmDefaults(
        @RequestBody request: FirmDefaultsUpdate,
    ): FirmDefaults
}

/** `PUT /v1/notifications/preferences` of notification-service (`updateNotificationPreferences`). */
interface UpdateNotificationPreferencesEndpoint {
    @PutMapping("/notifications/preferences")
    fun updateNotificationPreferences(
        @RequestBody request: PreferencesUpdate,
    ): Preferences
}

/** `GET /v1/email/unsubscribe/{token}` of notification-service (`viewUnsubscribe`). */
interface ViewUnsubscribeEndpoint {
    @GetMapping("/email/unsubscribe/{token}")
    fun viewUnsubscribe(
        @PathVariable("token") token: String,
    ): Unsubscribe
}
