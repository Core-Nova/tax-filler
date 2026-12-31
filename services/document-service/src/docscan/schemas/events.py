"""Payload schema versions of bus messages (PV15).

The table mirrors ``contracts/events/versions.yaml`` (a test compares them). Publishing
stamps ``schemaVersion`` into every payload that has none; consumers read a payload through
:func:`decode`, which applies the registered upcasters, so a handler sees the version it was
written for (or a newer one, read tolerantly).
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

FIELD = "schemaVersion"

EVENT_VERSIONS: dict[str, int] = {
    "document.scan": 1,
    "document.scan.requested.{country}": 1,
    "document.uploaded": 1,
    "document.extracted": 1,
    "document.failed": 1,
    "document.deleted": 1,
    "user.registered": 1,
    "user.verified": 1,
    "user.login_failed": 1,
    "user.consent_decided": 1,
    "user.deleted": 1,
    "user.erasure_completed": 1,
    "identity.grant.created.v1": 1,
    "identity.grant.revoked.v1": 1,
    "case.created": 1,
    "case.status_changed": 1,
    "case.awaiting_approval": 1,
    "case.approved": 1,
    "case.data_accessed": 1,
    "case.answered": 1,
    "case.answers_changed": 1,
    "case.documents_started": 1,
    "case.documents_requested": 1,
    "case.draft_expiring": 1,
    "case.health_data_erased": 1,
    "case.proposal_confirmed": 1,
    "case.review_opened": 1,
    "case.prepared": 1,
    "case.deleted": 1,
    "notify.email.requested": 1,
    "notify.email.sent": 1,
    "notify.email.failed": 1,
    "audit.decision.v1": 1,
    "flags.changed": 1,
    "identity.firm.created.v1": 1,
    "identity.member.joined.v1": 1,
    "identity.member.deactivated.v1": 1,
    "identity.member.changed.v1": 1,
    "identity.member.absence_set.v1": 1,
    "identity.member.absence_removed.v1": 1,
    "identity.firm.contact_joined.v1": 1,
    "identity.firm.self_signup_verified.v1": 1,
    "identity.firm.erasure_requested.v1": 1,
    "identity.firm.deleted.v1": 1,
    "identity.firm.client_deleted.v1": 1,
    "identity.firm.erasure_answered.v1": 1,
    "identity.firm.erasure_completed.v1": 1,
    "practice.client.status_changed.v1": 1,
    "practice.client.access_changed.v1": 1,
    "practice.client.self_signed_up.v1": 1,
    "practice.engagement.created.v1": 1,
    "practice.engagement.ended.v1": 1,
    "practice.proposal.sent.v1": 1,
    "practice.proposal.signed.v1": 1,
    "practice.poa.signed.v1": 1,
    "practice.portal.access_changed.v1": 1,
    "practice.poa.expiring.v1": 1,
    "practice.kep.expiring.v1": 1,
    "work.job.status_changed.v1": 1,
    "work.job.assigned.v1": 1,
    "work.capacity.changed.v1": 1,
    "work.request.sent.v1": 1,
    "work.request.completed.v1": 1,
    "work.request.item_changed.v1": 1,
    "work.approval.requested.v1": 1,
    "work.approval.answered.v1": 1,
    "work.deadline.due_soon.v1": 1,
    "work.deadline.missed.v1": 1,
    "work.deadline.closed.v1": 1,
    "work.timesheet.submitted.v1": 1,
    "work.timesheet.approved.v1": 1,
    "conversation.triage.item_created.v1": 1,
    "conversation.message.received.v1": 1,
    "conversation.message.sent.v1": 1,
    "conversation.reply.sent.v1": 1,
    "conversation.chat.read.v1": 1,
    "conversation.mention.created.v1": 1,
    "compliance.aml.submitted.v1": 1,
    "compliance.aml.high_risk.v1": 1,
    "compliance.aml.approved.v1": 1,
    "compliance.aml.rereview_due.v1": 1,
    "compliance.aml.evidence_released.v1": 1,
    "compliance.aml.clearance_ended.v1": 1,
    "compliance.aml.evidence_checked.v1": 1,
    "billing.firm_invoice.issued.v1": 1,
    "billing.firm_invoice.paid.v1": 1,
    "billing.firm_invoice.partly_paid.v1": 1,
    "billing.firm_invoice.overdue.v1": 1,
    "billing.firm_invoice.credited.v1": 1,
    "billing.plan.purchased.v1": 1,
    "billing.plan.withdrawn.v1": 1,
    "billing.plan.ended.v1": 1,
    "accounting.payroll_run.status_changed.v1": 1,
    "accounting.profile.changed.v1": 1,
    "accounting.vat_period.status_changed.v1": 1,
    "document.received": 1,
    "document.sorted": 1,
    "document.to_sort": 1,
    "document.statement_imported": 1,
    "document.statement_refused": 1,
    "document.file_purged": 1,
    "document.evidence_unconfirmed": 1,
    "notify.calendar_invite.requested": 1,
    "notify.requested": 1,
    "notify.sms.requested": 1,
    "work.job.planned.v1": 1,
    "work.time_entry.changed.v1": 1,
    "work.meeting.changed.v1": 1,
    "conversation.triage.item_changed.v1": 1,
    "search.doc.upserted.v1": 1,
    "search.doc.removed.v1": 1,
    "work.create_from_template": 1,
    "work.create_task": 1,
    "identity.taxpayer.created.v1": 1,
    "identity.taxpayer.archived.v1": 1,
    "identity.taxpayer.unarchived.v1": 1,
    "identity.taxpayer.claimed.v1": 1,
    "conversation.feedback.rated.v1": 1,
}

Upcaster = Callable[[dict[str, Any]], dict[str, Any]]

# (subject, from version) -> the step to the next version; empty while every payload is at 1.
UPCASTERS: dict[tuple[str, int], Upcaster] = {}


def current(subject: str) -> int:
    """The current version of ``subject``; 1 for one the table does not list."""
    if subject in EVENT_VERSIONS:
        return EVENT_VERSIONS[subject]
    head, _, last = subject.rpartition(".")
    if len(last) == 2 and last.isupper():  # a per-country subject: its catalogue key has {country}
        return EVENT_VERSIONS.get(f"{head}.{{country}}", 1)
    return 1


def stamp(subject: str, payload: dict[str, Any]) -> dict[str, Any]:
    """``payload`` with ``schemaVersion`` set to the current version, unless it declares one."""
    if FIELD in payload:
        return payload
    return {FIELD: current(subject), **payload}


def version_of(payload: dict[str, Any]) -> int:
    value = payload.get(FIELD)
    return value if isinstance(value, int) and not isinstance(value, bool) else 1


def upcast(
    subject: str, payload: dict[str, Any], steps: dict[tuple[str, int], Upcaster] | None = None
) -> dict[str, Any]:
    """Applies the upcasters of ``subject`` from the payload's version until none is left."""
    table = UPCASTERS if steps is None else steps
    version = version_of(payload)
    while (step := table.get((subject, version))) is not None:
        payload = step(dict(payload))
        version += 1
        payload[FIELD] = version
    return payload


def decode(subject: str, data: bytes) -> Any:
    """``json.loads`` plus upcasting for a JSON object; anything else is returned as parsed."""
    parsed = json.loads(data)
    return upcast(subject, parsed) if isinstance(parsed, dict) else parsed
