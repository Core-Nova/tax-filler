package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.MeResponse
import bg.taxfiller.identity.model.UserProfile
import org.springframework.stereotype.Component

/** The signed-in account to the `GET /v1/users/me` body: role names sorted, the tier as its code. */
@Component
class UserMapper {
    fun toMe(profile: UserProfile): MeResponse =
        MeResponse(
            profile.user.id,
            profile.user.email,
            profile.user.emailVerified,
            profile.roles.map { it.name }.sorted(),
            profile.tier.code,
        )
}
