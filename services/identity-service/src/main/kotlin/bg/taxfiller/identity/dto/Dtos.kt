package bg.taxfiller.identity.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

data class AdminUserDto(
    val id: UUID,
    val email: String,
    val status: String,
    val roles: List<String>,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
    val mfaEnabled: Boolean,
    /** GS12: how the account can sign in (`password`, `google`); never the Google subject id or address. */
    val signInMethods: List<String>,
)

data class AdminUserListDto(
    val users: List<AdminUserDto>,
)

data class SetRolesRequest(
    @field:NotNull @field:Size(max = 10) val roles: List<String>?,
)

data class SessionDto(
    val id: String,
    val createdAt: Instant,
    val lastSeenAt: Instant,
    val device: String?,
    /** Only in the owner's own list: the session the request's token belongs to. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val current: Boolean? = null,
)

data class SessionListDto(
    val sessions: List<SessionDto>,
)

data class MfaEnrolmentDto(
    val secret: String,
    val otpauthUri: String,
)

data class MfaCodeRequest(
    @field:NotBlank @field:Size(max = 32) val code: String,
)

data class RecoveryCodesDto(
    val recoveryCodes: List<String>,
)

data class MfaStatusDto(
    val enabled: Boolean,
    val recoveryCodesLeft: Int,
)
