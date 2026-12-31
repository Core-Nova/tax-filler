// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.util.UUID

// Not generated (implement these by hand):
//   GET /v1/legal/{document} (getLegalDocument): answer text/markdown
//   GET /login (loginPage): outside /v1 (framework or @Unversioned)
//   POST /login (submitLogin): outside /v1 (framework or @Unversioned)
//   GET /login/otp (otpPage): outside /v1 (framework or @Unversioned)
//   POST /login/otp (submitOtp): outside /v1 (framework or @Unversioned)
//   GET /login/otp/enrol (otpEnrolPage): outside /v1 (framework or @Unversioned)
//   POST /login/otp/enrol (submitOtpEnrol): outside /v1 (framework or @Unversioned)
//   POST /login/otp/done (otpDone): outside /v1 (framework or @Unversioned)
//   GET /oauth2/authorization/google (startGoogleSignIn): outside /v1 (framework or @Unversioned)
//   GET /login/oauth2/code/google (googleCallback): outside /v1 (framework or @Unversioned)
//   GET /login/google/terms (googleTermsPage): outside /v1 (framework or @Unversioned)
//   POST /login/google/terms (acceptGoogleTerms): outside /v1 (framework or @Unversioned)
//   POST /login/google/terms/cancel (cancelGoogleSignUp): outside /v1 (framework or @Unversioned)
//   GET /login/google/link (googleLinkPage): outside /v1 (framework or @Unversioned)
//   POST /login/google/link (submitGoogleLink): outside /v1 (framework or @Unversioned)
//   GET /login/google/confirm (googleReauthPage): outside /v1 (framework or @Unversioned)
//   POST /login/google/confirm (submitGoogleReauth): outside /v1 (framework or @Unversioned)
//   GET /logout (logoutPage): outside /v1 (framework or @Unversioned)
//   GET /.well-known/openid-configuration (oidcDiscovery): outside /v1 (framework or @Unversioned)
//   GET /oauth2/authorize (oauthAuthorize): outside /v1 (framework or @Unversioned)
//   POST /oauth2/token (oauthToken): outside /v1 (framework or @Unversioned)
//   GET /oauth2/jwks (oauthJwks): outside /v1 (framework or @Unversioned)
//   POST /oauth2/revoke (oauthRevoke): outside /v1 (framework or @Unversioned)
//   POST /oauth2/introspect (oauthIntrospect): outside /v1 (framework or @Unversioned)
//   GET /userinfo (oidcUserinfo): outside /v1 (framework or @Unversioned)
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/users/me/accountant-profile/acceptances` of identity-service (`acceptAsAccountant`). */
interface AcceptAsAccountantEndpoint {
    @PostMapping("/users/me/accountant-profile/acceptances")
    fun acceptAsAccountant(
        @RequestBody request: LegalAcceptanceRequest,
    ): LegalAcceptances
}

/** `POST /v1/client-claims/accept` of identity-service (`acceptClientClaim`). */
interface AcceptClientClaimEndpoint {
    @PostMapping("/client-claims/accept")
    @ResponseStatus(HttpStatus.CREATED)
    fun acceptClientClaim(
        @RequestBody request: ClientClaimRequest,
    ): ClientClaim
}

/** `POST /v1/contact-invites/accept` of identity-service (`acceptContactInvite`). */
interface AcceptContactInviteEndpoint {
    @PostMapping("/contact-invites/accept")
    @ResponseStatus(HttpStatus.CREATED)
    fun acceptContactInvite(
        @RequestBody request: InviteAccept,
    ): ContactJoined
}

/** `POST /v1/delegations/invitations/accept` of identity-service (`acceptDelegationInvitation`). */
interface AcceptDelegationInvitationEndpoint {
    @PostMapping("/delegations/invitations/accept")
    @ResponseStatus(HttpStatus.CREATED)
    fun acceptDelegationInvitation(
        @RequestBody request: AcceptDelegationInvitationRequest,
    ): Grant
}

/** `POST /v1/firms/current/acceptances` of identity-service (`acceptForFirm`). */
interface AcceptForFirmEndpoint {
    @PostMapping("/firms/current/acceptances")
    fun acceptForFirm(
        @RequestBody request: LegalAcceptanceRequest,
    ): LegalAcceptances
}

/** `POST /v1/invites/accept` of identity-service (`acceptInvite`). */
interface AcceptInviteEndpoint {
    @PostMapping("/invites/accept")
    @ResponseStatus(HttpStatus.CREATED)
    fun acceptInvite(
        @RequestBody request: InviteAccept,
    ): MemberRecord
}

/** `POST /v1/users/me/mfa/activate` of identity-service (`activateMfa`). */
interface ActivateMfaEndpoint {
    @PostMapping("/users/me/mfa/activate")
    fun activateMfa(
        @RequestBody request: MfaCodeRequest,
    ): RecoveryCodes
}

/** `POST /v1/admin/accountants/{userId}/approve` of identity-service (`approveAccountant`). */
interface ApproveAccountantEndpoint {
    @PostMapping("/admin/accountants/{userId}/approve")
    fun approveAccountant(
        @PathVariable("userId") userId: String,
    ): AdminAccountant
}

/** `POST /v1/admin/break-glass/{id}/approve` of identity-service (`approveBreakGlass`). */
interface ApproveBreakGlassEndpoint {
    @PostMapping("/admin/break-glass/{id}/approve")
    fun approveBreakGlass(
        @PathVariable("id") id: String,
    ): BreakGlassSession
}

/** `POST /v1/workspaces/{id}/clients/{taxpayerId}/archive` of identity-service (`archiveManagedClient`). */
interface ArchiveManagedClientEndpoint {
    @PostMapping("/workspaces/{id}/clients/{taxpayerId}/archive")
    fun archiveManagedClient(
        @PathVariable("id") id: String,
        @PathVariable("taxpayerId") taxpayerId: String,
    ): ManagedClient
}

/** `POST /v1/authz/check` of identity-service (`authzCheck`). */
interface AuthzCheckEndpoint {
    @PostMapping("/authz/check")
    fun authzCheck(
        @RequestBody request: AuthzCheckRequest,
    ): AuthzDecision
}

/** `POST /v1/users/me/mfa/enrol` of identity-service (`beginMfaEnrolment`). */
interface BeginMfaEnrolmentEndpoint {
    @PostMapping("/users/me/mfa/enrol")
    fun beginMfaEnrolment(): MfaEnrolment
}

/** `DELETE /v1/delegations/invitations/{id}` of identity-service (`cancelDelegationInvitation`). */
interface CancelDelegationInvitationEndpoint {
    @DeleteMapping("/delegations/invitations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun cancelDelegationInvitation(
        @PathVariable("id") id: String,
    )
}

/** `POST /v1/firms/current/erasure-requests/{id}/cancellation` of identity-service (`cancelFirmErasure`). */
interface CancelFirmErasureEndpoint {
    @PostMapping("/firms/current/erasure-requests/{id}/cancellation")
    fun cancelFirmErasure(
        @PathVariable("id") id: UUID,
    ): FirmErasure
}

/** `DELETE /v1/invites/{id}` of identity-service (`cancelInvite`). */
interface CancelInviteEndpoint {
    @DeleteMapping("/invites/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun cancelInvite(
        @PathVariable("id") id: String,
    )
}

/** `PATCH /v1/firms/current` of identity-service (`changeCurrentFirm`). */
interface ChangeCurrentFirmEndpoint {
    @PatchMapping("/firms/current")
    fun changeCurrentFirm(
        @RequestBody request: FirmPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Firm>
}

/** `PATCH /v1/members/{id}` of identity-service (`changeMember`). */
interface ChangeMemberEndpoint {
    @PatchMapping("/members/{id}")
    fun changeMember(
        @PathVariable("id") id: String,
        @RequestBody request: MemberPatch,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): MemberRecord
}

/** `POST /v1/users/me/password` of identity-service (`changeMyPassword`). */
interface ChangeMyPasswordEndpoint {
    @PostMapping("/users/me/password")
    fun changeMyPassword(
        @RequestBody request: ChangeMyPasswordRequest,
    ): EndedSessions
}

/** `POST /v1/firms/current/erasure-requests/{id}/confirmation` of identity-service (`confirmFirmErasure`). */
interface ConfirmFirmErasureEndpoint {
    @PostMapping("/firms/current/erasure-requests/{id}/confirmation")
    fun confirmFirmErasure(
        @PathVariable("id") id: UUID,
    ): FirmErasure
}

/** `POST /v1/users/me/email-change/confirm` of identity-service (`confirmMyEmailChange`). */
interface ConfirmMyEmailChangeEndpoint {
    @PostMapping("/users/me/email-change/confirm")
    fun confirmMyEmailChange(
        @RequestBody request: ConfirmMyEmailChangeRequest,
    ): EndedSessions
}

/** `POST /v1/users/me/phone/confirm` of identity-service (`confirmMyPhone`). */
interface ConfirmMyPhoneEndpoint {
    @PostMapping("/users/me/phone/confirm")
    fun confirmMyPhone(
        @RequestBody request: ConfirmMyPhoneRequest,
    ): PhoneStatus
}

/** `POST /v1/password-reset/confirm` of identity-service (`confirmPasswordReset`). */
interface ConfirmPasswordResetEndpoint {
    @PostMapping("/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun confirmPasswordReset(
        @RequestBody request: ConfirmPasswordResetRequest,
    )
}

/** `POST /v1/absences` of identity-service (`createAbsence`). */
interface CreateAbsenceEndpoint {
    @PostMapping("/absences")
    @ResponseStatus(HttpStatus.CREATED)
    fun createAbsence(
        @RequestBody request: AbsenceCreate,
    ): AbsenceRecord
}

/** `POST /v1/contact-invites` of identity-service (`createContactInvite`). */
interface CreateContactInviteEndpoint {
    @PostMapping("/contact-invites")
    @ResponseStatus(HttpStatus.CREATED)
    fun createContactInvite(
        @RequestBody request: ContactInviteCreate,
    ): ContactInvite
}

/** `POST /v1/delegations/invitations` of identity-service (`createDelegationInvitation`). */
interface CreateDelegationInvitationEndpoint {
    @PostMapping("/delegations/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    fun createDelegationInvitation(
        @RequestBody request: InvitationCreate,
    ): Invitation
}

/** `POST /v1/firms` of identity-service (`createFirm`). */
interface CreateFirmEndpoint {
    @PostMapping("/firms")
    fun createFirm(
        @RequestBody request: FirmCreate,
    ): ResponseEntity<Firm>
}

/** `POST /v1/invites` of identity-service (`createInvite`). */
interface CreateInviteEndpoint {
    @PostMapping("/invites")
    @ResponseStatus(HttpStatus.CREATED)
    fun createInvite(
        @RequestBody request: InviteCreate,
    ): InviteRecord
}

/** `POST /v1/workspaces/{id}/clients` of identity-service (`createManagedClient`). */
interface CreateManagedClientEndpoint {
    @PostMapping("/workspaces/{id}/clients")
    @ResponseStatus(HttpStatus.CREATED)
    fun createManagedClient(
        @PathVariable("id") id: String,
        @RequestBody request: ManagedClientCreate,
    ): ManagedClient
}

/** `POST /v1/users/me/consents` of identity-service (`decideMyConsent`). */
interface DecideMyConsentEndpoint {
    @PostMapping("/users/me/consents")
    fun decideMyConsent(
        @RequestBody request: ConsentDecisionRequest,
    ): Consents
}

/** `DELETE /v1/absences/{id}` of identity-service (`deleteAbsence`). */
interface DeleteAbsenceEndpoint {
    @DeleteMapping("/absences/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteAbsence(
        @PathVariable("id") id: String,
    )
}

/** `DELETE /v1/users/me` of identity-service (`deleteMe`). */
interface DeleteMeEndpoint {
    @DeleteMapping("/users/me")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun deleteMe(
        @RequestBody request: DeleteMeRequest,
    ): DeleteMeResponse
}

/** `POST /v1/users/me/tier/downgrade` of identity-service (`downgradeToPersonal`). */
interface DowngradeToPersonalEndpoint {
    @PostMapping("/users/me/tier/downgrade")
    fun downgradeToPersonal(): AccountTier
}

/** `POST /v1/admin/break-glass/{id}/end` of identity-service (`endBreakGlass`). */
interface EndBreakGlassEndpoint {
    @PostMapping("/admin/break-glass/{id}/end")
    fun endBreakGlass(
        @PathVariable("id") id: String,
    ): BreakGlassSession
}

/** `GET /v1/users/me/export` of identity-service (`exportMyAccount`). */
interface ExportMyAccountEndpoint {
    @GetMapping("/users/me/export")
    fun exportMyAccount(): AccountExport
}

/** `GET /v1/admin/users` of identity-service (`findUser`). */
interface FindUserEndpoint {
    @GetMapping("/admin/users")
    fun findUser(
        @RequestParam("email") email: String,
    ): FindUserResponse
}

/** `GET /v1/internal/accounts/{id}/contact-points` of identity-service (`getAccountContactPoints`). */
interface GetAccountContactPointsEndpoint {
    @GetMapping("/internal/accounts/{id}/contact-points")
    fun getAccountContactPoints(
        @PathVariable("id") id: String,
    ): ContactPoints
}

/** `GET /v1/firms/current` of identity-service (`getCurrentFirm`). */
interface GetCurrentFirmEndpoint {
    @GetMapping("/firms/current")
    fun getCurrentFirm(): ResponseEntity<Firm>
}

/** `GET /v1/admin/firm-erasures/{id}` of identity-service (`getFirmErasureForStaff`). */
interface GetFirmErasureForStaffEndpoint {
    @GetMapping("/admin/firm-erasures/{id}")
    fun getFirmErasureForStaff(
        @PathVariable("id") id: UUID,
    ): FirmErasure
}

/** `GET /v1/users/me` of identity-service (`getMe`). */
interface GetMeEndpoint {
    @GetMapping("/users/me")
    fun getMe(): Me
}

/** `GET /v1/members/{id}` of identity-service (`getMember`). */
interface GetMemberEndpoint {
    @GetMapping("/members/{id}")
    fun getMember(
        @PathVariable("id") id: String,
    ): MemberRecord
}

/** `GET /v1/users/me/mfa` of identity-service (`getMfaStatus`). */
interface GetMfaStatusEndpoint {
    @GetMapping("/users/me/mfa")
    fun getMfaStatus(): MfaStatus
}

/** `GET /v1/users/me/accountant-profile` of identity-service (`getMyAccountantProfile`). */
interface GetMyAccountantProfileEndpoint {
    @GetMapping("/users/me/accountant-profile")
    fun getMyAccountantProfile(): AccountantProfile
}

/** `GET /v1/users/me/tier` of identity-service (`getMyAccountTier`). */
interface GetMyAccountTierEndpoint {
    @GetMapping("/users/me/tier")
    fun getMyAccountTier(): AccountTier
}

/** `GET /v1/users/me/phone` of identity-service (`getMyPhone`). */
interface GetMyPhoneEndpoint {
    @GetMapping("/users/me/phone")
    fun getMyPhone(): PhoneStatus
}

/** `GET /v1/taxpayers/me` of identity-service (`getMyTaxpayer`). */
interface GetMyTaxpayerEndpoint {
    @GetMapping("/taxpayers/me")
    fun getMyTaxpayer(): Taxpayer
}

/** `GET /v1/workspaces/{id}` of identity-service (`getMyWorkspace`). */
interface GetMyWorkspaceEndpoint {
    @GetMapping("/workspaces/{id}")
    fun getMyWorkspace(
        @PathVariable("id") id: String,
    ): Workspace
}

/** `GET /v1/internal/self-signups/{signupId}` of identity-service (`getSelfSignup`). */
interface GetSelfSignupEndpoint {
    @GetMapping("/internal/self-signups/{signupId}")
    fun getSelfSignup(
        @PathVariable("signupId") signupId: UUID,
    ): SelfSignup
}

/** `GET /v1/users/{id}/erasure` of identity-service (`getUserErasure`). */
interface GetUserErasureEndpoint {
    @GetMapping("/users/{id}/erasure")
    fun getUserErasure(
        @PathVariable("id") id: String,
    ): ErasureStatus
}

/** `POST /v1/delegations/firm` of identity-service (`giveFirmClientGrant`). */
interface GiveFirmClientGrantEndpoint {
    @PostMapping("/delegations/firm")
    fun giveFirmClientGrant(
        @RequestBody request: GiveFirmClientGrantRequest,
    ): ResponseEntity<Grant>
}

/** `POST /v1/workspaces/{id}/clients/{taxpayerId}/invite` of identity-service (`inviteManagedClient`). */
interface InviteManagedClientEndpoint {
    @PostMapping("/workspaces/{id}/clients/{taxpayerId}/invite")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun inviteManagedClient(
        @PathVariable("id") id: String,
        @PathVariable("taxpayerId") taxpayerId: String,
        @RequestBody request: ManagedClientInvite,
    ): ManagedClient
}

/** `POST /v1/firm-self-joins` of identity-service (`joinFirmFromPage`). */
interface JoinFirmFromPageEndpoint {
    @PostMapping("/firm-self-joins")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun joinFirmFromPage(
        @RequestBody request: FirmSelfJoinRequest,
    ): JoinFirmFromPageResponse
}

/** `GET /v1/absences` of identity-service (`listAbsences`). */
interface ListAbsencesEndpoint {
    @GetMapping("/absences")
    fun listAbsences(): AbsencePage
}

/** `GET /v1/admin/accountants` of identity-service (`listAccountants`). */
interface ListAccountantsEndpoint {
    @GetMapping("/admin/accountants")
    fun listAccountants(
        @RequestParam("status", required = false) status: String?,
    ): ListAccountantsResponse
}

/** `GET /v1/workspaces/{id}/clients/{taxpayerId}/approval-links` of identity-service (`listApprovalLinks`). */
interface ListApprovalLinksEndpoint {
    @GetMapping("/workspaces/{id}/clients/{taxpayerId}/approval-links")
    fun listApprovalLinks(
        @PathVariable("id") id: String,
        @PathVariable("taxpayerId") taxpayerId: String,
    ): ApprovalLinks
}

/** `GET /v1/firms/current/acceptances` of identity-service (`listFirmAcceptances`). */
interface ListFirmAcceptancesEndpoint {
    @GetMapping("/firms/current/acceptances")
    fun listFirmAcceptances(): LegalAcceptances
}

/** `GET /v1/firms/current/erasure-requests` of identity-service (`listFirmErasures`). */
interface ListFirmErasuresEndpoint {
    @GetMapping("/firms/current/erasure-requests")
    fun listFirmErasures(): FirmErasureList
}

/** `GET /v1/admin/firm-erasures` of identity-service (`listFirmErasuresForStaff`). */
interface ListFirmErasuresForStaffEndpoint {
    @GetMapping("/admin/firm-erasures")
    fun listFirmErasuresForStaff(
        @RequestParam("status", required = false) status: String?,
    ): FirmErasureList
}

/** `GET /v1/invites` of identity-service (`listInvites`). */
interface ListInvitesEndpoint {
    @GetMapping("/invites")
    fun listInvites(): InvitePage
}

/** `GET /v1/legal` of identity-service (`listLegalDocuments`). */
interface ListLegalDocumentsEndpoint {
    @GetMapping("/legal")
    fun listLegalDocuments(): LegalIndex
}

/** `GET /v1/workspaces/{id}/clients` of identity-service (`listManagedClients`). */
interface ListManagedClientsEndpoint {
    @GetMapping("/workspaces/{id}/clients")
    fun listManagedClients(
        @PathVariable("id") id: String,
    ): ManagedClients
}

/** `GET /v1/members` of identity-service (`listMembers`). */
interface ListMembersEndpoint {
    @GetMapping("/members")
    fun listMembers(): MemberPage
}

/** `GET /v1/users/me/accountant-profile/acceptances` of identity-service (`listMyAccountantAcceptances`). */
interface ListMyAccountantAcceptancesEndpoint {
    @GetMapping("/users/me/accountant-profile/acceptances")
    fun listMyAccountantAcceptances(): LegalAcceptances
}

/** `GET /v1/admin/break-glass/mine` of identity-service (`listMyBreakGlass`). */
interface ListMyBreakGlassEndpoint {
    @GetMapping("/admin/break-glass/mine")
    fun listMyBreakGlass(): BreakGlassList
}

/** `GET /v1/users/me/consents` of identity-service (`listMyConsents`). */
interface ListMyConsentsEndpoint {
    @GetMapping("/users/me/consents")
    fun listMyConsents(): Consents
}

/** `GET /v1/delegations` of identity-service (`listMyDelegations`). */
interface ListMyDelegationsEndpoint {
    @GetMapping("/delegations")
    fun listMyDelegations(): MyDelegations
}

/** `GET /v1/users/me/firms` of identity-service (`listMyFirms`). */
interface ListMyFirmsEndpoint {
    @GetMapping("/users/me/firms")
    fun listMyFirms(): MyFirms
}

/** `GET /v1/users/me/sessions` of identity-service (`listMySessions`). */
interface ListMySessionsEndpoint {
    @GetMapping("/users/me/sessions")
    fun listMySessions(): ListMySessionsResponse
}

/** `GET /v1/users/me/sign-in-methods` of identity-service (`listMySignInMethods`). */
interface ListMySignInMethodsEndpoint {
    @GetMapping("/users/me/sign-in-methods")
    fun listMySignInMethods(): SignInMethods
}

/** `GET /v1/workspaces` of identity-service (`listMyWorkspaces`). */
interface ListMyWorkspacesEndpoint {
    @GetMapping("/workspaces")
    fun listMyWorkspaces(): Workspaces
}

/** `GET /v1/admin/break-glass` of identity-service (`listPendingBreakGlass`). */
interface ListPendingBreakGlassEndpoint {
    @GetMapping("/admin/break-glass")
    fun listPendingBreakGlass(): BreakGlassList
}

/** `GET /v1/record-kinds` of identity-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/admin/users/{id}/sessions` of identity-service (`listUserSessions`). */
interface ListUserSessionsEndpoint {
    @GetMapping("/admin/users/{id}/sessions")
    fun listUserSessions(
        @PathVariable("id") id: String,
    ): ListUserSessionsResponse
}

/** `POST /v1/admin/users/{id}/lock` of identity-service (`lockUser`). */
interface LockUserEndpoint {
    @PostMapping("/admin/users/{id}/lock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun lockUser(
        @PathVariable("id") id: String,
    )
}

/** `POST /v1/approval-links/open` of identity-service (`openApprovalLink`). */
interface OpenApprovalLinkEndpoint {
    @PostMapping("/approval-links/open")
    fun openApprovalLink(
        @RequestBody request: ApprovalLinkToken,
    ): ApprovalLinkState
}

/** `POST /v1/admin/break-glass/{id}/token` of identity-service (`openBreakGlass`). */
interface OpenBreakGlassEndpoint {
    @PostMapping("/admin/break-glass/{id}/token")
    fun openBreakGlass(
        @PathVariable("id") id: String,
    ): BreakGlassToken
}

/** `POST /v1/users/me/reauthentication/password` of identity-service (`reauthenticateWithPassword`). */
interface ReauthenticateWithPasswordEndpoint {
    @PostMapping("/users/me/reauthentication/password")
    fun reauthenticateWithPassword(
        @RequestBody request: ReauthenticateWithPasswordRequest,
    ): ReauthenticateWithPasswordResponse
}

/** `POST /v1/users/me/mfa/recovery-codes` of identity-service (`regenerateRecoveryCodes`). */
interface RegenerateRecoveryCodesEndpoint {
    @PostMapping("/users/me/mfa/recovery-codes")
    fun regenerateRecoveryCodes(
        @RequestBody request: MfaCodeRequest,
    ): RecoveryCodes
}

/** `POST /v1/users` of identity-service (`registerUser`). */
interface RegisterUserEndpoint {
    @PostMapping("/users")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun registerUser(
        @RequestBody request: RegisterRequest,
        @RequestHeader("X-Client-Ip", required = false) xClientIp: String?,
    ): RegisterUserResponse
}

/** `POST /v1/admin/accountants/{userId}/reject` of identity-service (`rejectAccountant`). */
interface RejectAccountantEndpoint {
    @PostMapping("/admin/accountants/{userId}/reject")
    fun rejectAccountant(
        @PathVariable("userId") userId: String,
        @RequestBody request: AccountantDecisionRequest,
    ): AdminAccountant
}

/** `POST /v1/admin/break-glass/{id}/reject` of identity-service (`rejectBreakGlass`). */
interface RejectBreakGlassEndpoint {
    @PostMapping("/admin/break-glass/{id}/reject")
    fun rejectBreakGlass(
        @PathVariable("id") id: String,
    ): BreakGlassSession
}

/** `DELETE /v1/users/me/phone` of identity-service (`removeMyPhone`). */
interface RemoveMyPhoneEndpoint {
    @DeleteMapping("/users/me/phone")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeMyPhone()
}

/** `POST /v1/users/me/tier/upgrade` of identity-service (`requestAccountantTier`). */
interface RequestAccountantTierEndpoint {
    @PostMapping("/users/me/tier/upgrade")
    fun requestAccountantTier(
        @RequestBody request: AccountantApplication,
    ): AccountTier
}

/** `POST /v1/admin/break-glass` of identity-service (`requestBreakGlass`). */
interface RequestBreakGlassEndpoint {
    @PostMapping("/admin/break-glass")
    @ResponseStatus(HttpStatus.CREATED)
    fun requestBreakGlass(
        @RequestBody request: BreakGlassRequest,
    ): BreakGlassSession
}

/** `POST /v1/firms/current/erasure-requests` of identity-service (`requestFirmErasure`). */
interface RequestFirmErasureEndpoint {
    @PostMapping("/firms/current/erasure-requests")
    @ResponseStatus(HttpStatus.CREATED)
    fun requestFirmErasure(
        @RequestBody request: FirmErasureRequestBody,
    ): FirmErasure
}

/** `POST /v1/users/me/email-change` of identity-service (`requestMyEmailChange`). */
interface RequestMyEmailChangeEndpoint {
    @PostMapping("/users/me/email-change")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun requestMyEmailChange(
        @RequestBody request: RequestMyEmailChangeRequest,
    ): RequestMyEmailChangeResponse
}

/** `POST /v1/password-reset/requests` of identity-service (`requestPasswordReset`). */
interface RequestPasswordResetEndpoint {
    @PostMapping("/password-reset/requests")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun requestPasswordReset(
        @RequestBody request: RequestPasswordResetRequest,
        @RequestHeader("X-Client-Ip", required = false) xClientIp: String?,
    ): RequestPasswordResetResponse
}

/** `POST /v1/users/me/phone/code` of identity-service (`resendMyPhoneCode`). */
interface ResendMyPhoneCodeEndpoint {
    @PostMapping("/users/me/phone/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun resendMyPhoneCode(): PhoneCodeSent
}

/** `POST /v1/admin/users/{id}/resend-verification` of identity-service (`resendVerification`). */
interface ResendVerificationEndpoint {
    @PostMapping("/admin/users/{id}/resend-verification")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun resendVerification(
        @PathVariable("id") id: String,
    )
}

/** `DELETE /v1/delegations/{id}` of identity-service (`revokeDelegation`). */
interface RevokeDelegationEndpoint {
    @DeleteMapping("/delegations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun revokeDelegation(
        @PathVariable("id") id: String,
    )
}

/** `POST /v1/approval-links/code` of identity-service (`sendApprovalCode`). */
interface SendApprovalCodeEndpoint {
    @PostMapping("/approval-links/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun sendApprovalCode(
        @RequestBody request: ApprovalLinkToken,
    ): ApprovalCodeSent
}

/** `POST /v1/workspaces/{id}/clients/{taxpayerId}/approval-links` of identity-service (`sendApprovalLink`). */
interface SendApprovalLinkEndpoint {
    @PostMapping("/workspaces/{id}/clients/{taxpayerId}/approval-links")
    @ResponseStatus(HttpStatus.CREATED)
    fun sendApprovalLink(
        @PathVariable("id") id: String,
        @PathVariable("taxpayerId") taxpayerId: String,
        @RequestBody request: ApprovalLinkCreate,
    ): ApprovalLink
}

/** `PUT /v1/users/me/phone` of identity-service (`setMyPhone`). */
interface SetMyPhoneEndpoint {
    @PutMapping("/users/me/phone")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun setMyPhone(
        @RequestBody request: SetMyPhoneRequest,
    ): PhoneCodeSent
}

/** `PUT /v1/admin/users/{id}/roles` of identity-service (`setRoles`). */
interface SetRolesEndpoint {
    @PutMapping("/admin/users/{id}/roles")
    fun setRoles(
        @PathVariable("id") id: String,
        @RequestBody request: SetRolesRequest,
    ): AdminUser
}

/** `POST /v1/admin/users/{id}/sign-out-everywhere` of identity-service (`signOutEverywhere`). */
interface SignOutEverywhereEndpoint {
    @PostMapping("/admin/users/{id}/sign-out-everywhere")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun signOutEverywhere(
        @PathVariable("id") id: String,
    )
}

/** `POST /v1/users/me/sessions/sign-out-everywhere` of identity-service (`signOutMyEverywhere`). */
interface SignOutMyEverywhereEndpoint {
    @PostMapping("/users/me/sessions/sign-out-everywhere")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun signOutMyEverywhere()
}

/** `POST /v1/users/me/sessions/sign-out-others` of identity-service (`signOutMyOtherSessions`). */
interface SignOutMyOtherSessionsEndpoint {
    @PostMapping("/users/me/sessions/sign-out-others")
    fun signOutMyOtherSessions(): SignOutMyOtherSessionsResponse
}

/** `DELETE /v1/users/me/sessions/{sessionId}` of identity-service (`signOutMySession`). */
interface SignOutMySessionEndpoint {
    @DeleteMapping("/users/me/sessions/{sessionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun signOutMySession(
        @PathVariable("sessionId") sessionId: String,
    )
}

/** `POST /v1/users/me/sign-in-methods/google` of identity-service (`startGoogleLink`). */
interface StartGoogleLinkEndpoint {
    @PostMapping("/users/me/sign-in-methods/google")
    fun startGoogleLink(
        @RequestBody(required = false) request: AppReturn?,
    ): LinkStart
}

/** `POST /v1/users/me/reauthentication` of identity-service (`startReauthentication`). */
interface StartReauthenticationEndpoint {
    @PostMapping("/users/me/reauthentication")
    fun startReauthentication(
        @RequestBody(required = false) request: AppReturn?,
    ): LinkStart
}

/** `POST /v1/users/me/accountant-profile` of identity-service (`submitMyAccountantProfile`). */
interface SubmitMyAccountantProfileEndpoint {
    @PostMapping("/users/me/accountant-profile")
    fun submitMyAccountantProfile(
        @RequestBody request: AccountantApplication,
    ): AccountantProfile
}

/** `POST /v1/admin/accountants/{userId}/suspend` of identity-service (`suspendAccountant`). */
interface SuspendAccountantEndpoint {
    @PostMapping("/admin/accountants/{userId}/suspend")
    fun suspendAccountant(
        @PathVariable("userId") userId: String,
        @RequestBody request: AccountantDecisionRequest,
    ): AdminAccountant
}

/** `POST /v1/users/me/active-firm` of identity-service (`switchActiveFirm`). */
interface SwitchActiveFirmEndpoint {
    @PostMapping("/users/me/active-firm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun switchActiveFirm(
        @RequestBody request: ActiveFirmRequest,
    )
}

/** `POST /v1/members/{id}/transitions` of identity-service (`transitionMember`). */
interface TransitionMemberEndpoint {
    @PostMapping("/members/{id}/transitions")
    fun transitionMember(
        @PathVariable("id") id: String,
        @RequestBody request: TransitionRequest,
    ): MemberRecord
}

/** `POST /v1/workspaces/{id}/clients/{taxpayerId}/unarchive` of identity-service (`unarchiveManagedClient`). */
interface UnarchiveManagedClientEndpoint {
    @PostMapping("/workspaces/{id}/clients/{taxpayerId}/unarchive")
    fun unarchiveManagedClient(
        @PathVariable("id") id: String,
        @PathVariable("taxpayerId") taxpayerId: String,
    ): ManagedClient
}

/** `DELETE /v1/users/me/sign-in-methods/google` of identity-service (`unlinkGoogle`). */
interface UnlinkGoogleEndpoint {
    @DeleteMapping("/users/me/sign-in-methods/google")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unlinkGoogle()
}

/** `POST /v1/admin/users/{id}/unlock` of identity-service (`unlockUser`). */
interface UnlockUserEndpoint {
    @PostMapping("/admin/users/{id}/unlock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unlockUser(
        @PathVariable("id") id: String,
    )
}

/** `POST /v1/approval-links/verify` of identity-service (`verifyApprovalCode`). */
interface VerifyApprovalCodeEndpoint {
    @PostMapping("/approval-links/verify")
    fun verifyApprovalCode(
        @RequestBody request: ApprovalLinkVerify,
    ): ApprovalTokenAnswer
}

/** `POST /v1/users/verify` of identity-service (`verifyEmail`). */
interface VerifyEmailEndpoint {
    @PostMapping("/users/verify")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun verifyEmail(
        @RequestBody request: VerifyEmailRequest,
    )
}
