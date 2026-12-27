// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import org.springframework.format.annotation.DateTimeFormat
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
import java.time.LocalDate
import java.util.UUID

// Not generated (implement these by hand):
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/requests/{id}/items/{itemId}/accept` of work-service (`acceptRequestItem`). */
interface AcceptRequestItemEndpoint {
    @PostMapping("/requests/{id}/items/{itemId}/accept")
    fun acceptRequestItem(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `POST /v1/approvals/{id}/answer` of work-service (`answerApproval`). */
interface AnswerApprovalEndpoint {
    @PostMapping("/approvals/{id}/answer")
    fun answerApproval(
        @PathVariable("id") id: UUID,
        @RequestBody request: ApprovalAnswer,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Approval>
}

/** `POST /v1/calendar/rsvp` of work-service (`answerCalendarLink`). */
interface AnswerCalendarLinkEndpoint {
    @PostMapping("/calendar/rsvp")
    fun answerCalendarLink(
        @RequestBody request: RsvpBody,
    ): RsvpResult
}

/** `POST /v1/calendar/meetings/{id}/response` of work-service (`answerCalendarMeeting`). */
interface AnswerCalendarMeetingEndpoint {
    @PostMapping("/calendar/meetings/{id}/response")
    fun answerCalendarMeeting(
        @PathVariable("id") id: UUID,
        @RequestBody request: MeetingResponseBody,
    ): CalendarMeeting
}

/** `POST /v1/jobs/{jobId}/templates/{templateId}/apply` of work-service (`applyTemplateToJob`). */
interface ApplyTemplateToJobEndpoint {
    @PostMapping("/jobs/{jobId}/templates/{templateId}/apply")
    @ResponseStatus(HttpStatus.CREATED)
    fun applyTemplateToJob(
        @PathVariable("jobId") jobId: UUID,
        @PathVariable("templateId") templateId: UUID,
        @RequestBody request: TemplateUseInput,
    ): AppliedTemplate
}

/** `POST /v1/timesheets/{memberId}/{week}/approve` of work-service (`approveTimesheet`). */
interface ApproveTimesheetEndpoint {
    @PostMapping("/timesheets/{memberId}/{week}/approve")
    fun approveTimesheet(
        @PathVariable("memberId") memberId: UUID,
        @PathVariable("week") week: String,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Timesheet>
}

/** `POST /v1/templates/{id}/archive` of work-service (`archiveTemplate`). */
interface ArchiveTemplateEndpoint {
    @PostMapping("/templates/{id}/archive")
    fun archiveTemplate(
        @PathVariable("id") id: UUID,
    ): Template
}

/** `POST /v1/jobs/bulk` of work-service (`bulkJob`). */
interface BulkJobEndpoint {
    @PostMapping("/jobs/bulk")
    fun bulkJob(
        @RequestBody request: BulkRequest,
    ): BulkResult
}

/** `POST /v1/tasks/bulk` of work-service (`bulkTask`). */
interface BulkTaskEndpoint {
    @PostMapping("/tasks/bulk")
    fun bulkTask(
        @RequestBody request: BulkRequest,
    ): BulkResult
}

/** `POST /v1/portal/booking/meetings/{id}/cancel` of work-service (`cancelBooking`). */
interface CancelBookingEndpoint {
    @PostMapping("/portal/booking/meetings/{id}/cancel")
    fun cancelBooking(
        @PathVariable("id") id: UUID,
    ): Booking
}

/** `POST /v1/calendar/meetings/{id}/cancel` of work-service (`cancelCalendarMeeting`). */
interface CancelCalendarMeetingEndpoint {
    @PostMapping("/calendar/meetings/{id}/cancel")
    fun cancelCalendarMeeting(
        @PathVariable("id") id: UUID,
    ): CalendarMeeting
}

/** `POST /v1/approvals` of work-service (`createApproval`). */
interface CreateApprovalEndpoint {
    @PostMapping("/approvals")
    fun createApproval(
        @RequestBody request: ApprovalData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Approval>
}

/** `POST /v1/automations` of work-service (`createAutomation`). */
interface CreateAutomationEndpoint {
    @PostMapping("/automations")
    fun createAutomation(
        @RequestBody request: AutomationData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Automation>
}

/** `POST /v1/portal/booking/meetings` of work-service (`createBooking`). */
interface CreateBookingEndpoint {
    @PostMapping("/portal/booking/meetings")
    @ResponseStatus(HttpStatus.CREATED)
    fun createBooking(
        @RequestBody request: BookingRequest,
    ): Booking
}

/** `POST /v1/calendar/meetings` of work-service (`createCalendarMeeting`). */
interface CreateCalendarMeetingEndpoint {
    @PostMapping("/calendar/meetings")
    @ResponseStatus(HttpStatus.CREATED)
    fun createCalendarMeeting(
        @RequestBody request: MeetingBody,
    ): CalendarMeeting
}

/** `POST /v1/deadlines` of work-service (`createDeadline`). */
interface CreateDeadlineEndpoint {
    @PostMapping("/deadlines")
    fun createDeadline(
        @RequestBody request: DeadlineData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Deadline>
}

/** `POST /v1/jobs` of work-service (`createJob`). */
interface CreateJobEndpoint {
    @PostMapping("/jobs")
    fun createJob(
        @RequestBody request: JobData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Job>
}

/** `POST /v1/job-templates` of work-service (`createJobTemplate`). */
interface CreateJobTemplateEndpoint {
    @PostMapping("/job-templates")
    fun createJobTemplate(
        @RequestBody request: JobTemplateData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<JobTemplate>
}

/** `POST /v1/meetings` of work-service (`createMeeting`). */
interface CreateMeetingEndpoint {
    @PostMapping("/meetings")
    fun createMeeting(
        @RequestBody request: MeetingData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Meeting>
}

/** `POST /v1/nra-letters` of work-service (`createNraLetter`). */
interface CreateNraLetterEndpoint {
    @PostMapping("/nra-letters")
    fun createNraLetter(
        @RequestBody request: NraLetterData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<NraLetter>
}

/** `POST /v1/registrations` of work-service (`createRegistration`). */
interface CreateRegistrationEndpoint {
    @PostMapping("/registrations")
    fun createRegistration(
        @RequestBody request: RegistrationData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Registration>
}

/** `POST /v1/requests` of work-service (`createRequest`). */
interface CreateRequestEndpoint {
    @PostMapping("/requests")
    fun createRequest(
        @RequestBody request: RequestData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Request>
}

/** `POST /v1/slots` of work-service (`createSlot`). */
interface CreateSlotEndpoint {
    @PostMapping("/slots")
    fun createSlot(
        @RequestBody request: SlotData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Slot>
}

/** `POST /v1/tasks` of work-service (`createTask`). */
interface CreateTaskEndpoint {
    @PostMapping("/tasks")
    fun createTask(
        @RequestBody request: TaskData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Task>
}

/** `POST /v1/templates` of work-service (`createTemplate`). */
interface CreateTemplateEndpoint {
    @PostMapping("/templates")
    fun createTemplate(
        @RequestBody request: TemplateInput,
    ): ResponseEntity<Template>
}

/** `POST /v1/time-entries` of work-service (`createTimeEntry`). */
interface CreateTimeEntryEndpoint {
    @PostMapping("/time-entries")
    fun createTimeEntry(
        @RequestBody request: TimeEntryData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<TimeEntry>
}

/** `PUT /v1/deadlines/decisions` of work-service (`decideDeadline`). */
interface DecideDeadlineEndpoint {
    @PutMapping("/deadlines/decisions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun decideDeadline(
        @RequestBody request: DeadlineDecisionInput,
    )
}

/** `DELETE /v1/approvals/{id}` of work-service (`deleteApproval`). */
interface DeleteApprovalEndpoint {
    @DeleteMapping("/approvals/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteApproval(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/automations/{id}` of work-service (`deleteAutomation`). */
interface DeleteAutomationEndpoint {
    @DeleteMapping("/automations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteAutomation(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/deadlines/{id}` of work-service (`deleteDeadline`). */
interface DeleteDeadlineEndpoint {
    @DeleteMapping("/deadlines/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteDeadline(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/jobs/{id}` of work-service (`deleteJob`). */
interface DeleteJobEndpoint {
    @DeleteMapping("/jobs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteJob(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/job-templates/{id}` of work-service (`deleteJobTemplate`). */
interface DeleteJobTemplateEndpoint {
    @DeleteMapping("/job-templates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteJobTemplate(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/meetings/{id}` of work-service (`deleteMeeting`). */
interface DeleteMeetingEndpoint {
    @DeleteMapping("/meetings/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteMeeting(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/registrations/{id}` of work-service (`deleteRegistration`). */
interface DeleteRegistrationEndpoint {
    @DeleteMapping("/registrations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteRegistration(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/requests/{id}` of work-service (`deleteRequest`). */
interface DeleteRequestEndpoint {
    @DeleteMapping("/requests/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteRequest(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/slots/{id}` of work-service (`deleteSlot`). */
interface DeleteSlotEndpoint {
    @DeleteMapping("/slots/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteSlot(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/tasks/{id}` of work-service (`deleteTask`). */
interface DeleteTaskEndpoint {
    @DeleteMapping("/tasks/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteTask(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/time-entries/{id}` of work-service (`deleteTimeEntry`). */
interface DeleteTimeEntryEndpoint {
    @DeleteMapping("/time-entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteTimeEntry(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/timer` of work-service (`discardTimer`). */
interface DiscardTimerEndpoint {
    @DeleteMapping("/timer")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun discardTimer()
}

/** `PATCH /v1/approvals/{id}` of work-service (`editApproval`). */
interface EditApprovalEndpoint {
    @PatchMapping("/approvals/{id}")
    fun editApproval(
        @PathVariable("id") id: UUID,
        @RequestBody request: ApprovalData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Approval>
}

/** `PATCH /v1/automations/{id}` of work-service (`editAutomation`). */
interface EditAutomationEndpoint {
    @PatchMapping("/automations/{id}")
    fun editAutomation(
        @PathVariable("id") id: UUID,
        @RequestBody request: AutomationData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Automation>
}

/** `PATCH /v1/deadlines/{id}` of work-service (`editDeadline`). */
interface EditDeadlineEndpoint {
    @PatchMapping("/deadlines/{id}")
    fun editDeadline(
        @PathVariable("id") id: UUID,
        @RequestBody request: DeadlineData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Deadline>
}

/** `PATCH /v1/jobs/{id}` of work-service (`editJob`). */
interface EditJobEndpoint {
    @PatchMapping("/jobs/{id}")
    fun editJob(
        @PathVariable("id") id: UUID,
        @RequestBody request: JobData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Job>
}

/** `PATCH /v1/job-templates/{id}` of work-service (`editJobTemplate`). */
interface EditJobTemplateEndpoint {
    @PatchMapping("/job-templates/{id}")
    fun editJobTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: JobTemplateData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<JobTemplate>
}

/** `PATCH /v1/meetings/{id}` of work-service (`editMeeting`). */
interface EditMeetingEndpoint {
    @PatchMapping("/meetings/{id}")
    fun editMeeting(
        @PathVariable("id") id: UUID,
        @RequestBody request: MeetingData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Meeting>
}

/** `PATCH /v1/nra-letters/{id}` of work-service (`editNraLetter`). */
interface EditNraLetterEndpoint {
    @PatchMapping("/nra-letters/{id}")
    fun editNraLetter(
        @PathVariable("id") id: UUID,
        @RequestBody request: NraLetterData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<NraLetter>
}

/** `PATCH /v1/registrations/{id}` of work-service (`editRegistration`). */
interface EditRegistrationEndpoint {
    @PatchMapping("/registrations/{id}")
    fun editRegistration(
        @PathVariable("id") id: UUID,
        @RequestBody request: RegistrationData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Registration>
}

/** `PATCH /v1/requests/{id}` of work-service (`editRequest`). */
interface EditRequestEndpoint {
    @PatchMapping("/requests/{id}")
    fun editRequest(
        @PathVariable("id") id: UUID,
        @RequestBody request: RequestData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `PATCH /v1/tasks/{id}` of work-service (`editTask`). */
interface EditTaskEndpoint {
    @PatchMapping("/tasks/{id}")
    fun editTask(
        @PathVariable("id") id: UUID,
        @RequestBody request: TaskData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Task>
}

/** `PUT /v1/templates/{id}` of work-service (`editTemplate`). */
interface EditTemplateEndpoint {
    @PutMapping("/templates/{id}")
    fun editTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: TemplateEdit,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Template>
}

/** `PATCH /v1/time-entries/{id}` of work-service (`editTimeEntry`). */
interface EditTimeEntryEndpoint {
    @PatchMapping("/time-entries/{id}")
    fun editTimeEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: TimeEntryData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TimeEntry>
}

/** `POST /v1/deadlines/generate` of work-service (`generateDeadlines`). */
interface GenerateDeadlinesEndpoint {
    @PostMapping("/deadlines/generate")
    fun generateDeadlines(
        @RequestParam("year") year: Int,
    ): GenerateResult
}

/** `POST /v1/job-templates/generate` of work-service (`generateRecurringJobs`). */
interface GenerateRecurringJobsEndpoint {
    @PostMapping("/job-templates/generate")
    fun generateRecurringJobs(
        @RequestParam("asOf", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) asOf: LocalDate?,
    ): RecurringGenerateResult
}

/** `GET /v1/approvals/{id}` of work-service (`getApproval`). */
interface GetApprovalEndpoint {
    @GetMapping("/approvals/{id}")
    fun getApproval(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Approval>
}

/** `GET /v1/approvals/{id}/history` of work-service (`getApprovalHistory`). */
interface GetApprovalHistoryEndpoint {
    @GetMapping("/approvals/{id}/history")
    fun getApprovalHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/automations/{id}` of work-service (`getAutomation`). */
interface GetAutomationEndpoint {
    @GetMapping("/automations/{id}")
    fun getAutomation(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Automation>
}

/** `GET /v1/automations/{id}/history` of work-service (`getAutomationHistory`). */
interface GetAutomationHistoryEndpoint {
    @GetMapping("/automations/{id}/history")
    fun getAutomationHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/booking/settings` of work-service (`getBookingSetup`). */
interface GetBookingSetupEndpoint {
    @GetMapping("/booking/settings")
    fun getBookingSetup(): BookingSetup
}

/** `GET /v1/calendar` of work-service (`getCalendar`). */
interface GetCalendarEndpoint {
    @GetMapping("/calendar")
    fun getCalendar(
        @RequestParam("scope", required = false) scope: String?,
        @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate,
        @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate,
        @RequestParam("layers", required = false) layers: String?,
    ): CalendarView
}

/** `GET /v1/calendar/meetings/{id}` of work-service (`getCalendarMeeting`). */
interface GetCalendarMeetingEndpoint {
    @GetMapping("/calendar/meetings/{id}")
    fun getCalendarMeeting(
        @PathVariable("id") id: UUID,
    ): CalendarMeeting
}

/** `GET /v1/capacity` of work-service (`getCapacity`). */
interface GetCapacityEndpoint {
    @GetMapping("/capacity")
    fun getCapacity(
        @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate,
        @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate,
        @RequestParam("member", required = false) member: UUID?,
    ): CapacityReport
}

/** `GET /v1/capacity/settings` of work-service (`getCapacitySettings`). */
interface GetCapacitySettingsEndpoint {
    @GetMapping("/capacity/settings")
    fun getCapacitySettings(): CapacitySettings
}

/** `GET /v1/checklists/{jobId}` of work-service (`getChecklist`). */
interface GetChecklistEndpoint {
    @GetMapping("/checklists/{jobId}")
    fun getChecklist(
        @PathVariable("jobId") jobId: UUID,
    ): ResponseEntity<Checklist>
}

/** `GET /v1/deadlines/{id}` of work-service (`getDeadline`). */
interface GetDeadlineEndpoint {
    @GetMapping("/deadlines/{id}")
    fun getDeadline(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Deadline>
}

/** `GET /v1/deadlines/{id}/history` of work-service (`getDeadlineHistory`). */
interface GetDeadlineHistoryEndpoint {
    @GetMapping("/deadlines/{id}/history")
    fun getDeadlineHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/hand-back` of work-service (`getHandBack`). */
interface GetHandBackEndpoint {
    @GetMapping("/hand-back")
    fun getHandBack(): HandBackResponse
}

/** `GET /v1/jobs/{id}` of work-service (`getJob`). */
interface GetJobEndpoint {
    @GetMapping("/jobs/{id}")
    fun getJob(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Job>
}

/** `GET /v1/jobs/{id}/history` of work-service (`getJobHistory`). */
interface GetJobHistoryEndpoint {
    @GetMapping("/jobs/{id}/history")
    fun getJobHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/job-templates/{id}` of work-service (`getJobTemplate`). */
interface GetJobTemplateEndpoint {
    @GetMapping("/job-templates/{id}")
    fun getJobTemplate(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<JobTemplate>
}

/** `GET /v1/job-templates/{id}/history` of work-service (`getJobTemplateHistory`). */
interface GetJobTemplateHistoryEndpoint {
    @GetMapping("/job-templates/{id}/history")
    fun getJobTemplateHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/meetings/{id}` of work-service (`getMeeting`). */
interface GetMeetingEndpoint {
    @GetMapping("/meetings/{id}")
    fun getMeeting(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Meeting>
}

/** `GET /v1/meetings/{id}/history` of work-service (`getMeetingHistory`). */
interface GetMeetingHistoryEndpoint {
    @GetMapping("/meetings/{id}/history")
    fun getMeetingHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/nra-letters/{id}` of work-service (`getNraLetter`). */
interface GetNraLetterEndpoint {
    @GetMapping("/nra-letters/{id}")
    fun getNraLetter(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<NraLetter>
}

/** `GET /v1/nra-letters/{id}/history` of work-service (`getNraLetterHistory`). */
interface GetNraLetterHistoryEndpoint {
    @GetMapping("/nra-letters/{id}/history")
    fun getNraLetterHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/planner/week` of work-service (`getPlannerWeek`). */
interface GetPlannerWeekEndpoint {
    @GetMapping("/planner/week")
    fun getPlannerWeek(
        @RequestParam("week") week: String,
    ): PlannerWeek
}

/** `GET /v1/registrations/{id}` of work-service (`getRegistration`). */
interface GetRegistrationEndpoint {
    @GetMapping("/registrations/{id}")
    fun getRegistration(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Registration>
}

/** `GET /v1/registrations/{id}/history` of work-service (`getRegistrationHistory`). */
interface GetRegistrationHistoryEndpoint {
    @GetMapping("/registrations/{id}/history")
    fun getRegistrationHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/requests/{id}` of work-service (`getRequest`). */
interface GetRequestEndpoint {
    @GetMapping("/requests/{id}")
    fun getRequest(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Request>
}

/** `GET /v1/requests/{id}/history` of work-service (`getRequestHistory`). */
interface GetRequestHistoryEndpoint {
    @GetMapping("/requests/{id}/history")
    fun getRequestHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/slots/{id}` of work-service (`getSlot`). */
interface GetSlotEndpoint {
    @GetMapping("/slots/{id}")
    fun getSlot(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Slot>
}

/** `GET /v1/tasks/{id}` of work-service (`getTask`). */
interface GetTaskEndpoint {
    @GetMapping("/tasks/{id}")
    fun getTask(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Task>
}

/** `GET /v1/tasks/{id}/history` of work-service (`getTaskHistory`). */
interface GetTaskHistoryEndpoint {
    @GetMapping("/tasks/{id}/history")
    fun getTaskHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/templates/{id}` of work-service (`getTemplate`). */
interface GetTemplateEndpoint {
    @GetMapping("/templates/{id}")
    fun getTemplate(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Template>
}

/** `GET /v1/templates/{id}/versions/{version}` of work-service (`getTemplateVersion`). */
interface GetTemplateVersionEndpoint {
    @GetMapping("/templates/{id}/versions/{version}")
    fun getTemplateVersion(
        @PathVariable("id") id: UUID,
        @PathVariable("version") version: Int,
    ): TemplateVersion
}

/** `GET /v1/time-entries/{id}` of work-service (`getTimeEntry`). */
interface GetTimeEntryEndpoint {
    @GetMapping("/time-entries/{id}")
    fun getTimeEntry(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<TimeEntry>
}

/** `GET /v1/timer` of work-service (`getTimer`). */
interface GetTimerEndpoint {
    @GetMapping("/timer")
    fun getTimer(): TimerState
}

/** `GET /v1/time-settings` of work-service (`getTimeSettings`). */
interface GetTimeSettingsEndpoint {
    @GetMapping("/time-settings")
    fun getTimeSettings(): TimeSettings
}

/** `GET /v1/timesheets/{memberId}/{week}` of work-service (`getTimesheet`). */
interface GetTimesheetEndpoint {
    @GetMapping("/timesheets/{memberId}/{week}")
    fun getTimesheet(
        @PathVariable("memberId") memberId: UUID,
        @PathVariable("week") week: String,
    ): ResponseEntity<Timesheet>
}

/** `GET /v1/timesheets/{memberId}/{week}/history` of work-service (`getTimesheetHistory`). */
interface GetTimesheetHistoryEndpoint {
    @GetMapping("/timesheets/{memberId}/{week}/history")
    fun getTimesheetHistory(
        @PathVariable("memberId") memberId: UUID,
        @PathVariable("week") week: String,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/time-values` of work-service (`getTimeValues`). */
interface GetTimeValuesEndpoint {
    @GetMapping("/time-values")
    fun getTimeValues(
        @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate,
        @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate,
    ): TimeValues
}

/** `GET /v1/approvals` of work-service (`listApprovals`). */
interface ListApprovalsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/approvals")
    fun listApprovals(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("job", required = false) job: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/automations` of work-service (`listAutomations`). */
interface ListAutomationsEndpoint {
    @GetMapping("/automations")
    fun listAutomations(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/portal/booking/meetings` of work-service (`listBookings`). */
interface ListBookingsEndpoint {
    @GetMapping("/portal/booking/meetings")
    fun listBookings(
        @RequestParam("clientId", required = false) clientId: UUID?,
    ): BookingList
}

/** `GET /v1/portal/booking/slots` of work-service (`listBookingSlots`). */
interface ListBookingSlotsEndpoint {
    @GetMapping("/portal/booking/slots")
    fun listBookingSlots(
        @RequestParam("clientId") clientId: UUID,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): BookingSlots
}

/** `GET /v1/deadlines` of work-service (`listDeadlines`). */
interface ListDeadlinesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/deadlines")
    fun listDeadlines(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/jobs` of work-service (`listJobs`). */
interface ListJobsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/jobs")
    fun listJobs(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("period", required = false) period: String?,
        @RequestParam("due", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) due: LocalDate?,
        @RequestParam("coveredFor", required = false) coveredFor: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/job-templates` of work-service (`listJobTemplates`). */
interface ListJobTemplatesEndpoint {
    @GetMapping("/job-templates")
    fun listJobTemplates(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/meetings` of work-service (`listMeetings`). */
interface ListMeetingsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/meetings")
    fun listMeetings(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/nra-letters` of work-service (`listNraLetters`). */
interface ListNraLettersEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/nra-letters")
    fun listNraLetters(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/portal/requests` of work-service (`listPortalRequests`). */
interface ListPortalRequestsEndpoint {
    @GetMapping("/portal/requests")
    fun listPortalRequests(): PortalRequestList
}

/** `GET /v1/portal/returns` of work-service (`listPortalReturns`). */
interface ListPortalReturnsEndpoint {
    @GetMapping("/portal/returns")
    fun listPortalReturns(
        @RequestParam("client") client: UUID,
    ): PortalReturnList
}

/** `GET /v1/record-kinds` of work-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/registrations` of work-service (`listRegistrations`). */
interface ListRegistrationsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/registrations")
    fun listRegistrations(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("kind", required = false) kind: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/registration-types` of work-service (`listRegistrationTypes`). */
interface ListRegistrationTypesEndpoint {
    @GetMapping("/registration-types")
    fun listRegistrationTypes(): RegistrationTypes
}

/** `GET /v1/requests` of work-service (`listRequests`). */
interface ListRequestsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/requests")
    fun listRequests(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/slots` of work-service (`listSlots`). */
interface ListSlotsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/slots")
    fun listSlots(
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/tasks` of work-service (`listTasks`). */
interface ListTasksEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/tasks")
    fun listTasks(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("job", required = false) job: UUID?,
        @RequestParam("due", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) due: LocalDate?,
        @RequestParam("coveredFor", required = false) coveredFor: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/templates/fields` of work-service (`listTemplateFields`). */
interface ListTemplateFieldsEndpoint {
    @GetMapping("/templates/fields")
    fun listTemplateFields(): TemplateFields
}

/** `GET /v1/templates` of work-service (`listTemplates`). */
interface ListTemplatesEndpoint {
    @GetMapping("/templates")
    fun listTemplates(
        @RequestParam("kind", required = false) kind: String?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("q", required = false) q: String?,
    ): TemplateList
}

/** `GET /v1/templates/uses` of work-service (`listTemplateUses`). */
interface ListTemplateUsesEndpoint {
    @GetMapping("/templates/uses")
    fun listTemplateUses(
        @RequestParam("target") target: UUID,
    ): TemplateUses
}

/** `GET /v1/time-entries` of work-service (`listTimeEntrys`). */
interface ListTimeEntrysEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/time-entries")
    fun listTimeEntrys(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("member", required = false) member: UUID?,
        @RequestParam("job", required = false) job: UUID?,
        @RequestParam("week", required = false) week: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `GET /v1/timesheets` of work-service (`listTimesheets`). */
interface ListTimesheetsEndpoint {
    @GetMapping("/timesheets")
    fun listTimesheets(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("member", required = false) member: UUID?,
        @RequestParam("week", required = false) week: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): RecordPage
}

/** `POST /v1/registrations/{id}/follow-ups` of work-service (`makeRegistrationFollowUps`). */
interface MakeRegistrationFollowUpsEndpoint {
    @PostMapping("/registrations/{id}/follow-ups")
    fun makeRegistrationFollowUps(
        @PathVariable("id") id: UUID,
        @RequestBody(required = false) request: FollowUpsRequest?,
    ): ResponseEntity<Registration>
}

/** `POST /v1/requests/{id}/items/{itemId}/received` of work-service (`markRequestItemReceived`). */
interface MarkRequestItemReceivedEndpoint {
    @PostMapping("/requests/{id}/items/{itemId}/received")
    fun markRequestItemReceived(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestBody(required = false) request: ItemReceivedInput?,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `POST /v1/planner/moves` of work-service (`movePlannerWork`). */
interface MovePlannerWorkEndpoint {
    @PostMapping("/planner/moves")
    fun movePlannerWork(
        @RequestBody request: PlannerMoveInput,
    ): PlannerMoveResult
}

/** `POST /v1/timer/pause` of work-service (`pauseTimer`). */
interface PauseTimerEndpoint {
    @PostMapping("/timer/pause")
    fun pauseTimer(): TimerState
}

/** `POST /v1/portal/requests/{id}/items/{itemId}/dont-have` of work-service (`portalRequestItemDontHave`). */
interface PortalRequestItemDontHaveEndpoint {
    @PostMapping("/portal/requests/{id}/items/{itemId}/dont-have")
    fun portalRequestItemDontHave(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestBody(required = false) request: DontHaveInput?,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalRequest>
}

/** `POST /v1/portal/requests/{id}/items/{itemId}/later` of work-service (`portalRequestItemLater`). */
interface PortalRequestItemLaterEndpoint {
    @PostMapping("/portal/requests/{id}/items/{itemId}/later")
    fun portalRequestItemLater(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestBody request: LaterInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalRequest>
}

/** `POST /v1/portal/requests/{id}/items/{itemId}/reopen` of work-service (`portalRequestItemReopen`). */
interface PortalRequestItemReopenEndpoint {
    @PostMapping("/portal/requests/{id}/items/{itemId}/reopen")
    fun portalRequestItemReopen(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PortalRequest>
}

/** `POST /v1/templates/preview` of work-service (`previewTemplate`). */
interface PreviewTemplateEndpoint {
    @PostMapping("/templates/preview")
    fun previewTemplate(
        @RequestBody request: TemplatePreviewInput,
    ): RenderedTemplate
}

/** `POST /v1/requests/{id}/items/{itemId}/reject` of work-service (`rejectRequestItem`). */
interface RejectRequestItemEndpoint {
    @PostMapping("/requests/{id}/items/{itemId}/reject")
    fun rejectRequestItem(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestBody request: RejectInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `POST /v1/requests/{id}/remind` of work-service (`remindRequest`). */
interface RemindRequestEndpoint {
    @PostMapping("/requests/{id}/remind")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun remindRequest(
        @PathVariable("id") id: UUID,
    )
}

/** `POST /v1/templates/{id}/render` of work-service (`renderTemplate`). */
interface RenderTemplateEndpoint {
    @PostMapping("/templates/{id}/render")
    fun renderTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: TemplateUseInput,
    ): RenderedTemplate
}

/** `POST /v1/jobs/{jobId}/templates/{templateId}/render` of work-service (`renderTemplateForJob`). */
interface RenderTemplateForJobEndpoint {
    @PostMapping("/jobs/{jobId}/templates/{templateId}/render")
    fun renderTemplateForJob(
        @PathVariable("jobId") jobId: UUID,
        @PathVariable("templateId") templateId: UUID,
        @RequestBody request: TemplateUseInput,
    ): RenderedTemplate
}

/** `POST /v1/requests/{id}/items/{itemId}/reopen` of work-service (`reopenRequestItem`). */
interface ReopenRequestItemEndpoint {
    @PostMapping("/requests/{id}/items/{itemId}/reopen")
    fun reopenRequestItem(
        @PathVariable("id") id: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `PUT /v1/calendar/meetings/{id}` of work-service (`replaceCalendarMeeting`). */
interface ReplaceCalendarMeetingEndpoint {
    @PutMapping("/calendar/meetings/{id}")
    fun replaceCalendarMeeting(
        @PathVariable("id") id: UUID,
        @RequestBody request: MeetingBody,
    ): CalendarMeeting
}

/** `POST /v1/portal/booking/meetings/{id}/reschedule` of work-service (`rescheduleBooking`). */
interface RescheduleBookingEndpoint {
    @PostMapping("/portal/booking/meetings/{id}/reschedule")
    fun rescheduleBooking(
        @PathVariable("id") id: UUID,
        @RequestBody request: RescheduleRequest,
    ): Booking
}

/** `POST /v1/templates/{id}/restore` of work-service (`restoreTemplate`). */
interface RestoreTemplateEndpoint {
    @PostMapping("/templates/{id}/restore")
    fun restoreTemplate(
        @PathVariable("id") id: UUID,
    ): Template
}

/** `POST /v1/timer/resume` of work-service (`resumeTimer`). */
interface ResumeTimerEndpoint {
    @PostMapping("/timer/resume")
    fun resumeTimer(): TimerState
}

/** `PUT /v1/booking/hours/{memberId}` of work-service (`saveBookingHours`). */
interface SaveBookingHoursEndpoint {
    @PutMapping("/booking/hours/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun saveBookingHours(
        @PathVariable("memberId") memberId: String,
        @RequestBody request: BookingHoursBody,
    )
}

/** `PUT /v1/booking/settings` of work-service (`saveBookingSettings`). */
interface SaveBookingSettingsEndpoint {
    @PutMapping("/booking/settings")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun saveBookingSettings(
        @RequestBody request: BookingSettings,
    )
}

/** `PUT /v1/checklists/{jobId}` of work-service (`saveChecklist`). */
interface SaveChecklistEndpoint {
    @PutMapping("/checklists/{jobId}")
    fun saveChecklist(
        @PathVariable("jobId") jobId: UUID,
        @RequestBody request: ChecklistInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Checklist>
}

/** `POST /v1/job-templates/seed` of work-service (`seedJobTemplates`). */
interface SeedJobTemplatesEndpoint {
    @PostMapping("/job-templates/seed")
    @ResponseStatus(HttpStatus.CREATED)
    fun seedJobTemplates(
        @RequestBody request: JobTemplateSeedRequest,
    ): JobTemplateSeedResult
}

/** `POST /v1/templates/seed` of work-service (`seedTemplates`). */
interface SeedTemplatesEndpoint {
    @PostMapping("/templates/seed")
    @ResponseStatus(HttpStatus.CREATED)
    fun seedTemplates(): TemplateList
}

/** `POST /v1/jobs/{id}/document-request` of work-service (`sendJobDocumentRequest`). */
interface SendJobDocumentRequestEndpoint {
    @PostMapping("/jobs/{id}/document-request")
    fun sendJobDocumentRequest(
        @PathVariable("id") id: UUID,
        @RequestBody(required = false) request: JobDocumentRequest?,
    ): ResponseEntity<Request>
}

/** `POST /v1/timesheets/{memberId}/{week}/sendback` of work-service (`sendTimesheetBack`). */
interface SendTimesheetBackEndpoint {
    @PostMapping("/timesheets/{memberId}/{week}/sendback")
    fun sendTimesheetBack(
        @PathVariable("memberId") memberId: UUID,
        @PathVariable("week") week: String,
        @RequestBody request: CommentInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Timesheet>
}

/** `PUT /v1/capacity/settings/default` of work-service (`setDefaultCapacity`). */
interface SetDefaultCapacityEndpoint {
    @PutMapping("/capacity/settings/default")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setDefaultCapacity(
        @RequestBody request: WeeklyHoursInput,
    )
}

/** `PUT /v1/capacity/settings/members/{memberId}` of work-service (`setMemberCapacity`). */
interface SetMemberCapacityEndpoint {
    @PutMapping("/capacity/settings/members/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setMemberCapacity(
        @PathVariable("memberId") memberId: UUID,
        @RequestBody request: WeeklyHoursInput,
    )
}

/** `PUT /v1/time-settings/members/{memberId}` of work-service (`setMemberRates`). */
interface SetMemberRatesEndpoint {
    @PutMapping("/time-settings/members/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setMemberRates(
        @PathVariable("memberId") memberId: UUID,
        @RequestBody request: MemberRatesInput,
    )
}

/** `PUT /v1/time-settings/services/{serviceKey}` of work-service (`setServiceRates`). */
interface SetServiceRatesEndpoint {
    @PutMapping("/time-settings/services/{serviceKey}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setServiceRates(
        @PathVariable("serviceKey") serviceKey: String,
        @RequestBody request: ServiceRatesInput,
    )
}

/** `PUT /v1/time-settings/rounding` of work-service (`setTimeRounding`). */
interface SetTimeRoundingEndpoint {
    @PutMapping("/time-settings/rounding")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setTimeRounding(
        @RequestBody request: RoundingInput,
    )
}

/** `POST /v1/job-templates/{id}/start` of work-service (`startJobFromTemplate`). */
interface StartJobFromTemplateEndpoint {
    @PostMapping("/job-templates/{id}/start")
    @ResponseStatus(HttpStatus.CREATED)
    fun startJobFromTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: StartJobRequest,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): StartedJob
}

/** `POST /v1/timer/start` of work-service (`startTimer`). */
interface StartTimerEndpoint {
    @PostMapping("/timer/start")
    fun startTimer(
        @RequestBody request: StartTimerInput,
    ): TimerState
}

/** `POST /v1/timer/stop` of work-service (`stopTimer`). */
interface StopTimerEndpoint {
    @PostMapping("/timer/stop")
    fun stopTimer(
        @RequestBody request: StopTimerInput,
    ): StoppedTimer
}

/** `POST /v1/timesheets/{memberId}/{week}/submit` of work-service (`submitTimesheet`). */
interface SubmitTimesheetEndpoint {
    @PostMapping("/timesheets/{memberId}/{week}/submit")
    fun submitTimesheet(
        @PathVariable("memberId") memberId: UUID,
        @PathVariable("week") week: String,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Timesheet>
}

/** `POST /v1/approvals/{id}/transitions` of work-service (`transitionApproval`). */
interface TransitionApprovalEndpoint {
    @PostMapping("/approvals/{id}/transitions")
    fun transitionApproval(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Approval>
}

/** `POST /v1/automations/{id}/transitions` of work-service (`transitionAutomation`). */
interface TransitionAutomationEndpoint {
    @PostMapping("/automations/{id}/transitions")
    fun transitionAutomation(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Automation>
}

/** `POST /v1/deadlines/{id}/transitions` of work-service (`transitionDeadline`). */
interface TransitionDeadlineEndpoint {
    @PostMapping("/deadlines/{id}/transitions")
    fun transitionDeadline(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Deadline>
}

/** `POST /v1/jobs/{id}/transitions` of work-service (`transitionJob`). */
interface TransitionJobEndpoint {
    @PostMapping("/jobs/{id}/transitions")
    fun transitionJob(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Job>
}

/** `POST /v1/job-templates/{id}/transitions` of work-service (`transitionJobTemplate`). */
interface TransitionJobTemplateEndpoint {
    @PostMapping("/job-templates/{id}/transitions")
    fun transitionJobTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<JobTemplate>
}

/** `POST /v1/meetings/{id}/transitions` of work-service (`transitionMeeting`). */
interface TransitionMeetingEndpoint {
    @PostMapping("/meetings/{id}/transitions")
    fun transitionMeeting(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Meeting>
}

/** `POST /v1/nra-letters/{id}/transitions` of work-service (`transitionNraLetter`). */
interface TransitionNraLetterEndpoint {
    @PostMapping("/nra-letters/{id}/transitions")
    fun transitionNraLetter(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<NraLetter>
}

/** `POST /v1/registrations/{id}/transitions` of work-service (`transitionRegistration`). */
interface TransitionRegistrationEndpoint {
    @PostMapping("/registrations/{id}/transitions")
    fun transitionRegistration(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Registration>
}

/** `POST /v1/requests/{id}/transitions` of work-service (`transitionRequest`). */
interface TransitionRequestEndpoint {
    @PostMapping("/requests/{id}/transitions")
    fun transitionRequest(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Request>
}

/** `POST /v1/tasks/{id}/transitions` of work-service (`transitionTask`). */
interface TransitionTaskEndpoint {
    @PostMapping("/tasks/{id}/transitions")
    fun transitionTask(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Task>
}
