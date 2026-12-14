package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.LinkStartDto
import bg.taxfiller.identity.dto.SignInMethodDto
import bg.taxfiller.identity.dto.SignInMethodsDto
import bg.taxfiller.identity.model.ExternalProvider
import bg.taxfiller.identity.model.LinkStart
import bg.taxfiller.identity.model.SignInMethod
import bg.taxfiller.identity.model.SignInMethods

/** Sign-in methods to their response shapes: method names and link times, never a subject id or an address. */
object SignInMethodMapper {
    fun toDto(
        methods: SignInMethods,
        googleAvailable: Boolean,
    ): SignInMethodsDto =
        SignInMethodsDto(
            methods =
                methods.methods().map { method ->
                    val linkedAt =
                        if (method ==
                            SignInMethod.GOOGLE
                        ) {
                            methods.links.firstOrNull { it.provider == ExternalProvider.GOOGLE }?.linkedAt
                        } else {
                            null
                        }
                    SignInMethodDto(method.wire, linkedAt)
                },
            googleAvailable = googleAvailable,
        )

    fun toDto(start: LinkStart): LinkStartDto = LinkStartDto(start.url, start.expiresAt)
}
