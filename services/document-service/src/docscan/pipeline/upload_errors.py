"""The one error the upload checks raise (``upload_check``, ``content_check``)."""

from __future__ import annotations


class UploadRejected(ValueError):
    """The file is not acceptable. ``code`` is the API problem code, ``message`` is safe to show."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message
