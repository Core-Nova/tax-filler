"""Error reporting to GlitchTip (OP01, ADR 0005): off by default, scrubbed at the source."""

from docscan.errortracking.event import ErrorContext
from docscan.errortracking.reporter import (
    NO_REPORTER,
    ErrorReporter,
    ScrubbingReporter,
    build_reporter,
    install,
    report_error,
)
from docscan.errortracking.settings import ErrorTrackingSettings

__all__ = [
    "NO_REPORTER",
    "ErrorContext",
    "ErrorReporter",
    "ErrorTrackingSettings",
    "ScrubbingReporter",
    "build_reporter",
    "install",
    "report_error",
]
