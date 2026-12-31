// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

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
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/clients/bulk` of practice-service (`bulkClientGroup`). */
interface BulkClientGroupEndpoint {
    @PostMapping("/clients/bulk")
    fun bulkClientGroup(
        @RequestBody request: BulkRequest,
    ): BulkResult
}

/** `POST /v1/proposals/{id}/fee-change` of practice-service (`changeProposalFees`). */
interface ChangeProposalFeesEndpoint {
    @PostMapping("/proposals/{id}/fee-change")
    fun changeProposalFees(
        @PathVariable("id") id: UUID,
        @RequestBody request: FeeChangeRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Proposal>
}

/** `POST /v1/assignments` of practice-service (`createAssignment`). */
interface CreateAssignmentEndpoint {
    @PostMapping("/assignments")
    @ResponseStatus(HttpStatus.CREATED)
    fun createAssignment(
        @RequestBody request: AssignmentData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Assignment
}

/** `POST /v1/clients` of practice-service (`createClientGroup`). */
interface CreateClientGroupEndpoint {
    @PostMapping("/clients")
    @ResponseStatus(HttpStatus.CREATED)
    fun createClientGroup(
        @RequestBody request: ClientGroupData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ClientGroup
}

/** `POST /v1/contacts` of practice-service (`createContact`). */
interface CreateContactEndpoint {
    @PostMapping("/contacts")
    @ResponseStatus(HttpStatus.CREATED)
    fun createContact(
        @RequestBody request: ContactData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Contact
}

/** `POST /v1/engagements` of practice-service (`createEngagement`). */
interface CreateEngagementEndpoint {
    @PostMapping("/engagements")
    @ResponseStatus(HttpStatus.CREATED)
    fun createEngagement(
        @RequestBody request: EngagementData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Engagement
}

/** `POST /v1/entities` of practice-service (`createEntity`). */
interface CreateEntityEndpoint {
    @PostMapping("/entities")
    @ResponseStatus(HttpStatus.CREATED)
    fun createEntity(
        @RequestBody request: EntityData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Entity
}

/** `POST /v1/facts` of practice-service (`createFact`). */
interface CreateFactEndpoint {
    @PostMapping("/facts")
    @ResponseStatus(HttpStatus.CREATED)
    fun createFact(
        @RequestBody request: FactData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Fact
}

/** `POST /v1/clients/{id}/individual-proposal` of practice-service (`createIndividualProposal`). */
interface CreateIndividualProposalEndpoint {
    @PostMapping("/clients/{id}/individual-proposal")
    fun createIndividualProposal(
        @PathVariable("id") id: UUID,
        @RequestBody request: IndividualProposalRequest,
    ): ResponseEntity<Proposal>
}

/** `POST /v1/intake-forms` of practice-service (`createIntakeForm`). */
interface CreateIntakeFormEndpoint {
    @PostMapping("/intake-forms")
    @ResponseStatus(HttpStatus.CREATED)
    fun createIntakeForm(
        @RequestBody request: IntakeFormData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): IntakeForm
}

/** `POST /v1/keps` of practice-service (`createKep`). */
interface CreateKepEndpoint {
    @PostMapping("/keps")
    @ResponseStatus(HttpStatus.CREATED)
    fun createKep(
        @RequestBody request: KepData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Kep
}

/** `POST /v1/leads` of practice-service (`createLead`). */
interface CreateLeadEndpoint {
    @PostMapping("/leads")
    @ResponseStatus(HttpStatus.CREATED)
    fun createLead(
        @RequestBody request: LeadData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Lead
}

/** `POST /v1/poas` of practice-service (`createPoa`). */
interface CreatePoaEndpoint {
    @PostMapping("/poas")
    @ResponseStatus(HttpStatus.CREATED)
    fun createPoa(
        @RequestBody request: PoaData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Poa
}

/** `POST /v1/portal-access` of practice-service (`createPortalAccess`). */
interface CreatePortalAccessEndpoint {
    @PostMapping("/portal-access")
    @ResponseStatus(HttpStatus.CREATED)
    fun createPortalAccess(
        @RequestBody request: PortalAccessData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): PortalAccess
}

/** `POST /v1/proposals` of practice-service (`createProposal`). */
interface CreateProposalEndpoint {
    @PostMapping("/proposals")
    @ResponseStatus(HttpStatus.CREATED)
    fun createProposal(
        @RequestBody request: ProposalData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Proposal
}

/** `POST /v1/related-people` of practice-service (`createRelatedPerson`). */
interface CreateRelatedPersonEndpoint {
    @PostMapping("/related-people")
    @ResponseStatus(HttpStatus.CREATED)
    fun createRelatedPerson(
        @RequestBody request: RelatedPersonData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): RelatedPerson
}

/** `POST /v1/services` of practice-service (`createService`). */
interface CreateServiceEndpoint {
    @PostMapping("/services")
    @ResponseStatus(HttpStatus.CREATED)
    fun createService(
        @RequestBody request: ServiceData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Service
}

/** `DELETE /v1/assignments/{id}` of practice-service (`deleteAssignment`). */
interface DeleteAssignmentEndpoint {
    @DeleteMapping("/assignments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteAssignment(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/contacts/{id}` of practice-service (`deleteContact`). */
interface DeleteContactEndpoint {
    @DeleteMapping("/contacts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteContact(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/engagements/{id}` of practice-service (`deleteEngagement`). */
interface DeleteEngagementEndpoint {
    @DeleteMapping("/engagements/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteEngagement(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/entities/{id}` of practice-service (`deleteEntity`). */
interface DeleteEntityEndpoint {
    @DeleteMapping("/entities/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteEntity(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/facts/{id}` of practice-service (`deleteFact`). */
interface DeleteFactEndpoint {
    @DeleteMapping("/facts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteFact(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/firm-branding/logo` of practice-service (`deleteFirmBrandingLogo`). */
interface DeleteFirmBrandingLogoEndpoint {
    @DeleteMapping("/firm-branding/logo")
    fun deleteFirmBrandingLogo(): Branding
}

/** `DELETE /v1/intake-forms/{id}` of practice-service (`deleteIntakeForm`). */
interface DeleteIntakeFormEndpoint {
    @DeleteMapping("/intake-forms/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteIntakeForm(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/keps/{id}` of practice-service (`deleteKep`). */
interface DeleteKepEndpoint {
    @DeleteMapping("/keps/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteKep(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/leads/{id}` of practice-service (`deleteLead`). */
interface DeleteLeadEndpoint {
    @DeleteMapping("/leads/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteLead(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/poas/{id}` of practice-service (`deletePoa`). */
interface DeletePoaEndpoint {
    @DeleteMapping("/poas/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePoa(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/portal-access/{id}` of practice-service (`deletePortalAccess`). */
interface DeletePortalAccessEndpoint {
    @DeleteMapping("/portal-access/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePortalAccess(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/proposals/{id}` of practice-service (`deleteProposal`). */
interface DeleteProposalEndpoint {
    @DeleteMapping("/proposals/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteProposal(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/related-people/{id}` of practice-service (`deleteRelatedPerson`). */
interface DeleteRelatedPersonEndpoint {
    @DeleteMapping("/related-people/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteRelatedPerson(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/services/{id}` of practice-service (`deleteService`). */
interface DeleteServiceEndpoint {
    @DeleteMapping("/services/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteService(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `GET /v1/assignments/{id}` of practice-service (`getAssignment`). */
interface GetAssignmentEndpoint {
    @GetMapping("/assignments/{id}")
    fun getAssignment(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Assignment>
}

/** `GET /v1/service-catalogue/{key}` of practice-service (`getCatalogueService`). */
interface GetCatalogueServiceEndpoint {
    @GetMapping("/service-catalogue/{key}")
    fun getCatalogueService(
        @PathVariable("key") key: String,
    ): CatalogueServiceDetail
}

/** `GET /v1/clients/{id}` of practice-service (`getClientGroup`). */
interface GetClientGroupEndpoint {
    @GetMapping("/clients/{id}")
    fun getClientGroup(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<ClientGroup>
}

/** `GET /v1/proposals/{id}/consumer-contract` of practice-service (`getConsumerContract`). */
interface GetConsumerContractEndpoint {
    @GetMapping("/proposals/{id}/consumer-contract")
    fun getConsumerContract(
        @PathVariable("id") id: UUID,
    ): ConsumerBlock
}

/** `GET /v1/contacts/{id}` of practice-service (`getContact`). */
interface GetContactEndpoint {
    @GetMapping("/contacts/{id}")
    fun getContact(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Contact>
}

/** `GET /v1/engagements/{id}` of practice-service (`getEngagement`). */
interface GetEngagementEndpoint {
    @GetMapping("/engagements/{id}")
    fun getEngagement(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Engagement>
}

/** `GET /v1/entities/{id}` of practice-service (`getEntity`). */
interface GetEntityEndpoint {
    @GetMapping("/entities/{id}")
    fun getEntity(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Entity>
}

/** `GET /v1/facts/{id}` of practice-service (`getFact`). */
interface GetFactEndpoint {
    @GetMapping("/facts/{id}")
    fun getFact(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Fact>
}

/** `GET /v1/entities/{id}/filing-authority` of practice-service (`getFilingAuthority`). */
interface GetFilingAuthorityEndpoint {
    @GetMapping("/entities/{id}/filing-authority")
    fun getFilingAuthority(
        @PathVariable("id") id: UUID,
        @RequestParam("authority", required = false) authority: String?,
    ): FilingAuthority
}

/** `GET /v1/internal/entities/{id}/filing-authority` of practice-service (`getFilingAuthorityForService`). */
interface GetFilingAuthorityForServiceEndpoint {
    @GetMapping("/internal/entities/{id}/filing-authority")
    fun getFilingAuthorityForService(
        @PathVariable("id") id: UUID,
        @RequestParam("firmId") firmId: UUID,
        @RequestParam("authority", required = false) authority: String?,
    ): FilingAuthority
}

/** `GET /v1/firm-branding` of practice-service (`getFirmBranding`). */
interface GetFirmBrandingEndpoint {
    @GetMapping("/firm-branding")
    fun getFirmBranding(): Branding
}

/** `GET /v1/firm-legal-details` of practice-service (`getFirmLegalDetails`). */
interface GetFirmLegalDetailsEndpoint {
    @GetMapping("/firm-legal-details")
    fun getFirmLegalDetails(): ResponseEntity<FirmLegalDetails>
}

/** `GET /v1/intake-forms/{id}` of practice-service (`getIntakeForm`). */
interface GetIntakeFormEndpoint {
    @GetMapping("/intake-forms/{id}")
    fun getIntakeForm(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<IntakeForm>
}

/** `GET /v1/keps/{id}` of practice-service (`getKep`). */
interface GetKepEndpoint {
    @GetMapping("/keps/{id}")
    fun getKep(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Kep>
}

/** `GET /v1/leads/{id}` of practice-service (`getLead`). */
interface GetLeadEndpoint {
    @GetMapping("/leads/{id}")
    fun getLead(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Lead>
}

/** `GET /v1/poas/{id}` of practice-service (`getPoa`). */
interface GetPoaEndpoint {
    @GetMapping("/poas/{id}")
    fun getPoa(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Poa>
}

/** `GET /v1/poas/{id}/text` of practice-service (`getPoaText`). */
interface GetPoaTextEndpoint {
    @GetMapping("/poas/{id}/text")
    fun getPoaText(
        @PathVariable("id") id: UUID,
    ): PoaTextView
}

/** `GET /v1/portal-access/{id}` of practice-service (`getPortalAccess`). */
interface GetPortalAccessEndpoint {
    @GetMapping("/portal-access/{id}")
    fun getPortalAccess(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PortalAccess>
}

/** `GET /v1/proposals/{id}` of practice-service (`getProposal`). */
interface GetProposalEndpoint {
    @GetMapping("/proposals/{id}")
    fun getProposal(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Proposal>
}

/** `GET /v1/proposals/{id}/fee-letter` of practice-service (`getProposalFeeLetter`). */
interface GetProposalFeeLetterEndpoint {
    @GetMapping("/proposals/{id}/fee-letter")
    fun getProposalFeeLetter(
        @PathVariable("id") id: UUID,
    ): FeeLetter
}

/** `GET /v1/public/branding/{firmId}` of practice-service (`getPublicBranding`). */
interface GetPublicBrandingEndpoint {
    @GetMapping("/public/branding/{firmId}")
    fun getPublicBranding(
        @PathVariable("firmId") firmId: UUID,
    ): Branding
}

/** `GET /v1/public/firms/{slug}` of practice-service (`getPublicFirmPage`). */
interface GetPublicFirmPageEndpoint {
    @GetMapping("/public/firms/{slug}")
    fun getPublicFirmPage(
        @PathVariable("slug") slug: String,
    ): PublicFirmPage
}

/** `GET /v1/public/firms/by-id/{firmId}` of practice-service (`getPublicFirmSlug`). */
interface GetPublicFirmSlugEndpoint {
    @GetMapping("/public/firms/by-id/{firmId}")
    fun getPublicFirmSlug(
        @PathVariable("firmId") firmId: UUID,
    ): PublicFirmSlug
}

/** `GET /v1/public-page` of practice-service (`getPublicPage`). */
interface GetPublicPageEndpoint {
    @GetMapping("/public-page")
    fun getPublicPage(): ResponseEntity<FirmPublicPage>
}

/** `GET /v1/related-people/{id}` of practice-service (`getRelatedPerson`). */
interface GetRelatedPersonEndpoint {
    @GetMapping("/related-people/{id}")
    fun getRelatedPerson(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<RelatedPerson>
}

/** `GET /v1/services/{id}` of practice-service (`getService`). */
interface GetServiceEndpoint {
    @GetMapping("/services/{id}")
    fun getService(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Service>
}

/** `GET /v1/service-catalogue` of practice-service (`getServiceCatalogue`). */
interface GetServiceCatalogueEndpoint {
    @GetMapping("/service-catalogue")
    fun getServiceCatalogue(
        @RequestParam("group", required = false) group: String?,
        @RequestParam("q", required = false) q: String?,
    ): ServiceCatalogue
}

/** `GET /v1/clients/{id}/service-suggestions` of practice-service (`getServiceSuggestions`). */
interface GetServiceSuggestionsEndpoint {
    @GetMapping("/clients/{id}/service-suggestions")
    fun getServiceSuggestions(
        @PathVariable("id") id: UUID,
    ): ServiceSuggestions
}

/** `POST /v1/portal-access/{id}/invite` of practice-service (`invitePortalAccess`). */
interface InvitePortalAccessEndpoint {
    @PostMapping("/portal-access/{id}/invite")
    fun invitePortalAccess(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalAccess>
}

/** `GET /v1/assignments/{id}/history` of practice-service (`listAssignmentHistory`). */
interface ListAssignmentHistoryEndpoint {
    @GetMapping("/assignments/{id}/history")
    fun listAssignmentHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/assignments` of practice-service (`listAssignments`). */
interface ListAssignmentsEndpoint {
    @GetMapping("/assignments")
    fun listAssignments(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): AssignmentPage
}

/** `GET /v1/clients/{id}/history` of practice-service (`listClientGroupHistory`). */
interface ListClientGroupHistoryEndpoint {
    @GetMapping("/clients/{id}/history")
    fun listClientGroupHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/clients` of practice-service (`listClientGroups`). */
interface ListClientGroupsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/clients")
    fun listClientGroups(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): ClientGroupPage
}

/** `GET /v1/contacts/{id}/history` of practice-service (`listContactHistory`). */
interface ListContactHistoryEndpoint {
    @GetMapping("/contacts/{id}/history")
    fun listContactHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/contacts` of practice-service (`listContacts`). */
interface ListContactsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/contacts")
    fun listContacts(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): ContactPage
}

/** `GET /v1/engagements/{id}/history` of practice-service (`listEngagementHistory`). */
interface ListEngagementHistoryEndpoint {
    @GetMapping("/engagements/{id}/history")
    fun listEngagementHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/engagements` of practice-service (`listEngagements`). */
interface ListEngagementsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/engagements")
    fun listEngagements(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): EngagementPage
}

/** `GET /v1/entities/{id}/history` of practice-service (`listEntityHistory`). */
interface ListEntityHistoryEndpoint {
    @GetMapping("/entities/{id}/history")
    fun listEntityHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/entities` of practice-service (`listEntitys`). */
interface ListEntitysEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/entities")
    fun listEntitys(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): EntityPage
}

/** `GET /v1/facts/{id}/history` of practice-service (`listFactHistory`). */
interface ListFactHistoryEndpoint {
    @GetMapping("/facts/{id}/history")
    fun listFactHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/facts` of practice-service (`listFacts`). */
interface ListFactsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/facts")
    fun listFacts(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): FactPage
}

/** `GET /v1/intake-forms/{id}/history` of practice-service (`listIntakeFormHistory`). */
interface ListIntakeFormHistoryEndpoint {
    @GetMapping("/intake-forms/{id}/history")
    fun listIntakeFormHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/intake-forms` of practice-service (`listIntakeForms`). */
interface ListIntakeFormsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/intake-forms")
    fun listIntakeForms(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): IntakeFormPage
}

/** `GET /v1/keps/{id}/history` of practice-service (`listKepHistory`). */
interface ListKepHistoryEndpoint {
    @GetMapping("/keps/{id}/history")
    fun listKepHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/keps` of practice-service (`listKeps`). */
interface ListKepsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/keps")
    fun listKeps(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("holder", required = false) holder: UUID?,
        @RequestParam("expiringWithin", required = false) expiringWithin: Int?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): KepPage
}

/** `GET /v1/leads/{id}/history` of practice-service (`listLeadHistory`). */
interface ListLeadHistoryEndpoint {
    @GetMapping("/leads/{id}/history")
    fun listLeadHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/leads` of practice-service (`listLeads`). */
interface ListLeadsEndpoint {
    @GetMapping("/leads")
    fun listLeads(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): LeadPage
}

/** `GET /v1/poas/{id}/history` of practice-service (`listPoaHistory`). */
interface ListPoaHistoryEndpoint {
    @GetMapping("/poas/{id}/history")
    fun listPoaHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/poas` of practice-service (`listPoas`). */
interface ListPoasEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/poas")
    fun listPoas(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("expiringWithin", required = false) expiringWithin: Int?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PoaPage
}

/** `GET /v1/portal-access/{id}/history` of practice-service (`listPortalAccessHistory`). */
interface ListPortalAccessHistoryEndpoint {
    @GetMapping("/portal-access/{id}/history")
    fun listPortalAccessHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/portal-access` of practice-service (`listPortalAccesss`). */
interface ListPortalAccesssEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/portal-access")
    fun listPortalAccesss(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PortalAccessPage
}

/** `GET /v1/proposals/{id}/history` of practice-service (`listProposalHistory`). */
interface ListProposalHistoryEndpoint {
    @GetMapping("/proposals/{id}/history")
    fun listProposalHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/proposals` of practice-service (`listProposals`). */
interface ListProposalsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/proposals")
    fun listProposals(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): ProposalPage
}

/** `GET /v1/record-kinds` of practice-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/related-people` of practice-service (`listRelatedPeople`). */
interface ListRelatedPeopleEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/related-people")
    fun listRelatedPeople(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RelatedPersonPage
}

/** `GET /v1/related-people/{id}/history` of practice-service (`listRelatedPersonHistory`). */
interface ListRelatedPersonHistoryEndpoint {
    @GetMapping("/related-people/{id}/history")
    fun listRelatedPersonHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/services/{id}/history` of practice-service (`listServiceHistory`). */
interface ListServiceHistoryEndpoint {
    @GetMapping("/services/{id}/history")
    fun listServiceHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/services` of practice-service (`listServices`). */
interface ListServicesEndpoint {
    @GetMapping("/services")
    fun listServices(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): ServicePage
}

/** `POST /v1/internal/contact-matches` of practice-service (`matchContactsByEmail`). */
interface MatchContactsByEmailEndpoint {
    @PostMapping("/internal/contact-matches")
    fun matchContactsByEmail(
        @RequestBody request: ContactMatchRequest,
    ): ContactMatches
}

/** `POST /v1/portal/proposals/{id}/accept` of practice-service (`portalAcceptProposal`). */
interface PortalAcceptProposalEndpoint {
    @PostMapping("/portal/proposals/{id}/accept")
    fun portalAcceptProposal(
        @PathVariable("id") id: UUID,
        @RequestBody request: AcceptProposalRequest,
    ): PortalProposal
}

/** `POST /v1/portal/poas/{id}/approve` of practice-service (`portalApprovePoa`). */
interface PortalApprovePoaEndpoint {
    @PostMapping("/portal/poas/{id}/approve")
    fun portalApprovePoa(
        @PathVariable("id") id: UUID,
        @RequestBody request: ApprovePoaRequest,
    ): PortalPoa
}

/** `PUT /v1/portal/news-consent` of practice-service (`portalDecideNewsConsent`). */
interface PortalDecideNewsConsentEndpoint {
    @PutMapping("/portal/news-consent")
    fun portalDecideNewsConsent(
        @RequestBody request: NewsConsentRequest,
        @RequestParam("client") client: UUID,
    ): NewsConsent
}

/** `POST /v1/portal/proposals/{id}/decline` of practice-service (`portalDeclineProposal`). */
interface PortalDeclineProposalEndpoint {
    @PostMapping("/portal/proposals/{id}/decline")
    fun portalDeclineProposal(
        @PathVariable("id") id: UUID,
        @RequestBody request: DeclineProposalRequest,
    ): PortalProposal
}

/** `GET /v1/portal/proposals/{id}/contract` of practice-service (`portalGetContractCopy`). */
interface PortalGetContractCopyEndpoint {
    @GetMapping("/portal/proposals/{id}/contract")
    fun portalGetContractCopy(
        @PathVariable("id") id: UUID,
    ): ConsumerContractCopy
}

/** `GET /v1/portal/poas/{id}/copy` of practice-service (`portalGetPoaCopy`). */
interface PortalGetPoaCopyEndpoint {
    @GetMapping("/portal/poas/{id}/copy")
    fun portalGetPoaCopy(
        @PathVariable("id") id: UUID,
    ): PoaCopy
}

/** `GET /v1/portal/proposals/{id}` of practice-service (`portalGetProposal`). */
interface PortalGetProposalEndpoint {
    @GetMapping("/portal/proposals/{id}")
    fun portalGetProposal(
        @PathVariable("id") id: UUID,
    ): PortalProposal
}

/** `GET /v1/portal/proposals/{id}/fee-letter` of practice-service (`portalGetProposalFeeLetter`). */
interface PortalGetProposalFeeLetterEndpoint {
    @GetMapping("/portal/proposals/{id}/fee-letter")
    fun portalGetProposalFeeLetter(
        @PathVariable("id") id: UUID,
    ): FeeLetter
}

/** `GET /v1/portal/clients/{id}/entities` of practice-service (`portalListEntities`). */
interface PortalListEntitiesEndpoint {
    @GetMapping("/portal/clients/{id}/entities")
    fun portalListEntities(
        @PathVariable("id") id: UUID,
    ): PortalEntityPage
}

/** `GET /v1/portal/clients/{id}/fee-letters` of practice-service (`portalListFeeLetters`). */
interface PortalListFeeLettersEndpoint {
    @GetMapping("/portal/clients/{id}/fee-letters")
    fun portalListFeeLetters(
        @PathVariable("id") id: UUID,
    ): FeeLetterPage
}

/** `GET /v1/portal/poas` of practice-service (`portalListPoas`). */
interface PortalListPoasEndpoint {
    @GetMapping("/portal/poas")
    fun portalListPoas(
        @RequestParam("client") client: UUID,
    ): PortalPoaPage
}

/** `GET /v1/portal/clients/{id}/proposals` of practice-service (`portalListProposals`). */
interface PortalListProposalsEndpoint {
    @GetMapping("/portal/clients/{id}/proposals")
    fun portalListProposals(
        @PathVariable("id") id: UUID,
    ): PortalProposalPage
}

/** `GET /v1/portal/news-consent` of practice-service (`portalReadNewsConsent`). */
interface PortalReadNewsConsentEndpoint {
    @GetMapping("/portal/news-consent")
    fun portalReadNewsConsent(
        @RequestParam("client") client: UUID,
    ): NewsConsent
}

/** `POST /v1/portal/proposals/{id}/withdrawal` of practice-service (`portalWithdrawFromContract`). */
interface PortalWithdrawFromContractEndpoint {
    @PostMapping("/portal/proposals/{id}/withdrawal")
    fun portalWithdrawFromContract(
        @PathVariable("id") id: UUID,
        @RequestBody request: WithdrawContractRequest,
    ): ConsumerBlock
}

/** `POST /v1/portal/poas/{id}/withdraw` of practice-service (`portalWithdrawPoa`). */
interface PortalWithdrawPoaEndpoint {
    @PostMapping("/portal/poas/{id}/withdraw")
    fun portalWithdrawPoa(
        @PathVariable("id") id: UUID,
    ): PortalPoa
}

/** `POST /v1/proposals/{id}/sign-callback` of practice-service (`proposalSignCallback`). */
interface ProposalSignCallbackEndpoint {
    @PostMapping("/proposals/{id}/sign-callback")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun proposalSignCallback(
        @PathVariable("id") id: UUID,
        @RequestBody request: SignCallback,
        @RequestHeader("X-Signature") xSignature: String,
    )
}

/** `POST /v1/services/seed` of practice-service (`seedServices`). */
interface SeedServicesEndpoint {
    @PostMapping("/services/seed")
    @ResponseStatus(HttpStatus.CREATED)
    fun seedServices(
        @RequestBody request: ServiceSeedRequest,
    ): ServiceSeedResult
}

/** `POST /v1/proposals/{id}/send` of practice-service (`sendProposal`). */
interface SendProposalEndpoint {
    @PostMapping("/proposals/{id}/send")
    fun sendProposal(
        @PathVariable("id") id: UUID,
        @RequestBody(required = false) request: SendProposalRequest?,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Proposal>
}

/** `POST /v1/proposals/{id}/consumer-contract/settlement` of practice-service (`settleConsumerWithdrawal`). */
interface SettleConsumerWithdrawalEndpoint {
    @PostMapping("/proposals/{id}/consumer-contract/settlement")
    fun settleConsumerWithdrawal(
        @PathVariable("id") id: UUID,
        @RequestBody request: SettleWithdrawalRequest,
    ): ConsumerBlock
}

/** `POST /v1/assignments/{id}/transitions` of practice-service (`transitionAssignment`). */
interface TransitionAssignmentEndpoint {
    @PostMapping("/assignments/{id}/transitions")
    fun transitionAssignment(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Assignment>
}

/** `POST /v1/clients/{id}/transitions` of practice-service (`transitionClientGroup`). */
interface TransitionClientGroupEndpoint {
    @PostMapping("/clients/{id}/transitions")
    fun transitionClientGroup(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<ClientGroup>
}

/** `POST /v1/contacts/{id}/transitions` of practice-service (`transitionContact`). */
interface TransitionContactEndpoint {
    @PostMapping("/contacts/{id}/transitions")
    fun transitionContact(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Contact>
}

/** `POST /v1/engagements/{id}/transitions` of practice-service (`transitionEngagement`). */
interface TransitionEngagementEndpoint {
    @PostMapping("/engagements/{id}/transitions")
    fun transitionEngagement(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Engagement>
}

/** `POST /v1/entities/{id}/transitions` of practice-service (`transitionEntity`). */
interface TransitionEntityEndpoint {
    @PostMapping("/entities/{id}/transitions")
    fun transitionEntity(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Entity>
}

/** `POST /v1/facts/{id}/transitions` of practice-service (`transitionFact`). */
interface TransitionFactEndpoint {
    @PostMapping("/facts/{id}/transitions")
    fun transitionFact(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Fact>
}

/** `POST /v1/intake-forms/{id}/transitions` of practice-service (`transitionIntakeForm`). */
interface TransitionIntakeFormEndpoint {
    @PostMapping("/intake-forms/{id}/transitions")
    fun transitionIntakeForm(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<IntakeForm>
}

/** `POST /v1/keps/{id}/transitions` of practice-service (`transitionKep`). */
interface TransitionKepEndpoint {
    @PostMapping("/keps/{id}/transitions")
    fun transitionKep(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Kep>
}

/** `POST /v1/leads/{id}/transitions` of practice-service (`transitionLead`). */
interface TransitionLeadEndpoint {
    @PostMapping("/leads/{id}/transitions")
    fun transitionLead(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Lead>
}

/** `POST /v1/poas/{id}/transitions` of practice-service (`transitionPoa`). */
interface TransitionPoaEndpoint {
    @PostMapping("/poas/{id}/transitions")
    fun transitionPoa(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Poa>
}

/** `POST /v1/portal-access/{id}/transitions` of practice-service (`transitionPortalAccess`). */
interface TransitionPortalAccessEndpoint {
    @PostMapping("/portal-access/{id}/transitions")
    fun transitionPortalAccess(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalAccess>
}

/** `POST /v1/proposals/{id}/transitions` of practice-service (`transitionProposal`). */
interface TransitionProposalEndpoint {
    @PostMapping("/proposals/{id}/transitions")
    fun transitionProposal(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Proposal>
}

/** `POST /v1/related-people/{id}/transitions` of practice-service (`transitionRelatedPerson`). */
interface TransitionRelatedPersonEndpoint {
    @PostMapping("/related-people/{id}/transitions")
    fun transitionRelatedPerson(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<RelatedPerson>
}

/** `POST /v1/services/{id}/transitions` of practice-service (`transitionService`). */
interface TransitionServiceEndpoint {
    @PostMapping("/services/{id}/transitions")
    fun transitionService(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Service>
}

/** `PATCH /v1/assignments/{id}` of practice-service (`updateAssignment`). */
interface UpdateAssignmentEndpoint {
    @PatchMapping("/assignments/{id}")
    fun updateAssignment(
        @PathVariable("id") id: UUID,
        @RequestBody request: AssignmentData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Assignment>
}

/** `PATCH /v1/clients/{id}` of practice-service (`updateClientGroup`). */
interface UpdateClientGroupEndpoint {
    @PatchMapping("/clients/{id}")
    fun updateClientGroup(
        @PathVariable("id") id: UUID,
        @RequestBody request: ClientGroupData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<ClientGroup>
}

/** `PATCH /v1/contacts/{id}` of practice-service (`updateContact`). */
interface UpdateContactEndpoint {
    @PatchMapping("/contacts/{id}")
    fun updateContact(
        @PathVariable("id") id: UUID,
        @RequestBody request: ContactData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Contact>
}

/** `PATCH /v1/engagements/{id}` of practice-service (`updateEngagement`). */
interface UpdateEngagementEndpoint {
    @PatchMapping("/engagements/{id}")
    fun updateEngagement(
        @PathVariable("id") id: UUID,
        @RequestBody request: EngagementData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Engagement>
}

/** `PATCH /v1/entities/{id}` of practice-service (`updateEntity`). */
interface UpdateEntityEndpoint {
    @PatchMapping("/entities/{id}")
    fun updateEntity(
        @PathVariable("id") id: UUID,
        @RequestBody request: EntityData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Entity>
}

/** `PATCH /v1/facts/{id}` of practice-service (`updateFact`). */
interface UpdateFactEndpoint {
    @PatchMapping("/facts/{id}")
    fun updateFact(
        @PathVariable("id") id: UUID,
        @RequestBody request: FactData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Fact>
}

/** `PUT /v1/firm-branding` of practice-service (`updateFirmBranding`). */
interface UpdateFirmBrandingEndpoint {
    @PutMapping("/firm-branding")
    fun updateFirmBranding(
        @RequestBody request: BrandingUpdate,
    ): Branding
}

/** `PUT /v1/firm-legal-details` of practice-service (`updateFirmLegalDetails`). */
interface UpdateFirmLegalDetailsEndpoint {
    @PutMapping("/firm-legal-details")
    fun updateFirmLegalDetails(
        @RequestBody request: FirmLegalDetailsUpdate,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<FirmLegalDetails>
}

/** `PATCH /v1/intake-forms/{id}` of practice-service (`updateIntakeForm`). */
interface UpdateIntakeFormEndpoint {
    @PatchMapping("/intake-forms/{id}")
    fun updateIntakeForm(
        @PathVariable("id") id: UUID,
        @RequestBody request: IntakeFormData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<IntakeForm>
}

/** `PATCH /v1/keps/{id}` of practice-service (`updateKep`). */
interface UpdateKepEndpoint {
    @PatchMapping("/keps/{id}")
    fun updateKep(
        @PathVariable("id") id: UUID,
        @RequestBody request: KepData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Kep>
}

/** `PATCH /v1/leads/{id}` of practice-service (`updateLead`). */
interface UpdateLeadEndpoint {
    @PatchMapping("/leads/{id}")
    fun updateLead(
        @PathVariable("id") id: UUID,
        @RequestBody request: LeadData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Lead>
}

/** `PATCH /v1/poas/{id}` of practice-service (`updatePoa`). */
interface UpdatePoaEndpoint {
    @PatchMapping("/poas/{id}")
    fun updatePoa(
        @PathVariable("id") id: UUID,
        @RequestBody request: PoaData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Poa>
}

/** `PATCH /v1/portal-access/{id}` of practice-service (`updatePortalAccess`). */
interface UpdatePortalAccessEndpoint {
    @PatchMapping("/portal-access/{id}")
    fun updatePortalAccess(
        @PathVariable("id") id: UUID,
        @RequestBody request: PortalAccessData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalAccess>
}

/** `PATCH /v1/proposals/{id}` of practice-service (`updateProposal`). */
interface UpdateProposalEndpoint {
    @PatchMapping("/proposals/{id}")
    fun updateProposal(
        @PathVariable("id") id: UUID,
        @RequestBody request: ProposalData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Proposal>
}

/** `PUT /v1/public-page` of practice-service (`updatePublicPage`). */
interface UpdatePublicPageEndpoint {
    @PutMapping("/public-page")
    fun updatePublicPage(
        @RequestBody request: FirmPublicPageUpdate,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<FirmPublicPage>
}

/** `PATCH /v1/related-people/{id}` of practice-service (`updateRelatedPerson`). */
interface UpdateRelatedPersonEndpoint {
    @PatchMapping("/related-people/{id}")
    fun updateRelatedPerson(
        @PathVariable("id") id: UUID,
        @RequestBody request: RelatedPersonData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<RelatedPerson>
}

/** `PATCH /v1/services/{id}` of practice-service (`updateService`). */
interface UpdateServiceEndpoint {
    @PatchMapping("/services/{id}")
    fun updateService(
        @PathVariable("id") id: UUID,
        @RequestBody request: ServiceData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Service>
}

/** `PUT /v1/firm-branding/logo` of practice-service (`uploadFirmBrandingLogo`). */
interface UploadFirmBrandingLogoEndpoint {
    @PutMapping("/firm-branding/logo")
    fun uploadFirmBrandingLogo(
        @RequestBody request: BrandingLogoUpload,
    ): Branding
}
