"""S3-compatible object storage (SeaweedFS locally). Originals are never exposed by a public URL:
the only URLs handed out are a short-lived pre-signed PUT bound to one key, type and length (upload)
and, for the owner's data export, a short-lived pre-signed GET bound to one key (download)."""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from datetime import datetime
from typing import IO, Any, Protocol, cast
from urllib.parse import quote

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from docscan.config import Settings

EXPORT_COPIES = "export-copies"


class ObjectMissingError(Exception):
    pass


class Paginator(Protocol):
    def paginate(self, **kwargs: Any) -> Iterable[dict[str, Any]]: ...


class S3Client(Protocol):
    """The part of boto3's S3 client this module calls (boto3 ships no type information)."""

    def generate_presigned_url(self, client_method: str, /, **kwargs: Any) -> str: ...
    def head_object(self, **kwargs: Any) -> dict[str, Any]: ...
    def get_object(self, **kwargs: Any) -> dict[str, Any]: ...
    def put_object(self, **kwargs: Any) -> dict[str, Any]: ...
    def delete_object(self, **kwargs: Any) -> dict[str, Any]: ...
    def list_objects_v2(self, **kwargs: Any) -> dict[str, Any]: ...
    def head_bucket(self, **kwargs: Any) -> dict[str, Any]: ...
    def get_paginator(self, operation_name: str) -> Paginator: ...
    def upload_fileobj(
        self, fileobj: IO[bytes], bucket: str, key: str, /, **kwargs: Any
    ) -> None: ...
    def download_fileobj(self, bucket: str, key: str, fileobj: IO[bytes], /) -> None: ...


def _body(response: dict[str, Any]) -> bytes:
    """The bytes of a ``get_object`` answer."""
    data: bytes = response["Body"].read()
    return data


class Storage:
    def __init__(self, settings: Settings):
        self.bucket = settings.s3_bucket
        self.prefix = settings.s3_prefix
        self._ttl = settings.upload_url_ttl
        self.client = self._make_client(settings, settings.s3_endpoint)
        # SigV4 signs the Host header, a browser URL needs a client for the public host.
        self._signer = (
            self.client
            if settings.signing_endpoint == settings.s3_endpoint
            else self._make_client(settings, settings.signing_endpoint)
        )

    @staticmethod
    def _make_client(settings: Settings, endpoint: str) -> S3Client:
        client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                retries={"max_attempts": 3, "mode": "standard"},
                connect_timeout=5,
                read_timeout=30,
            ),
        )
        return cast(S3Client, client)

    # keys --------------------------------------------------------------------------
    def document_prefix(self, owner_id: str, doc_id: uuid.UUID | str) -> str:
        return f"{self.prefix}{quote(owner_id, safe='')}/{doc_id}/"

    def original_key(self, owner_id: str, doc_id: uuid.UUID | str) -> str:
        return self.document_prefix(owner_id, doc_id) + "original"

    def taxpayer_original_key(self, taxpayer_id: str, doc_id: uuid.UUID | str) -> str:
        """AC09 layout (flag ``privacy.taxpayer_keys``): every object of a taxpayer under
        ``<prefix>taxpayers/<taxpayer id>/``, so it can be listed, erased or given a lifecycle rule
        as one. Documents stored before keep their key (``document.storage_key``)."""
        return f"{self.prefix}taxpayers/{quote(taxpayer_id, safe='')}/documents/{doc_id}/original"

    def taxpayer_prefix(self, taxpayer_id: str) -> str:
        return f"{self.prefix}taxpayers/{quote(taxpayer_id, safe='')}/"

    @staticmethod
    def object_prefix(storage_key: str) -> str:
        """The folder of a document's objects (original and page images), from its stored key:
        right for both layouts."""
        return storage_key.rsplit("/", 1)[0] + "/"

    def export_copy_key(self, copy_id: str, doc_id: uuid.UUID | str) -> str:
        """A short-lived plain copy of a sealed original for the data export link (AC09)."""
        return f"{self.prefix}{EXPORT_COPIES}/{copy_id}/{doc_id}"

    def firm_file_key(self, firm_id: str, file_id: uuid.UUID | str) -> str:
        """A firm file (AX11), under the firm's own prefix."""
        return f"{self.prefix}firm/{quote(str(firm_id), safe='')}/{file_id}/original"

    def firm_file_version_key(self, firm_id: str, file_id: uuid.UUID | str, number: int) -> str:
        """Version ``number`` (2 and later) of a firm file, next to its ``original``."""
        return f"{self.prefix}firm/{quote(str(firm_id), safe='')}/{file_id}/v{number}"

    def firm_file_prefix(self, firm_id: str, file_id: uuid.UUID | str) -> str:
        return f"{self.prefix}firm/{quote(str(firm_id), safe='')}/{file_id}/"

    def page_key(self, original_key: str, n: int) -> str:
        return original_key.rsplit("/", 1)[0] + f"/pages/{n}.png"

    def text_key(self, original_key: str) -> str:
        return original_key.rsplit("/", 1)[0] + "/text.json"

    # operations --------------------------------------------------------------------
    def presign_put(self, key: str, content_type: str, size: int) -> str:
        return self._signer.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.bucket,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": size,
            },
            ExpiresIn=self._ttl,
            HttpMethod="PUT",
        )

    def presign_get(self, key: str, ttl: int, filename: str) -> str:
        """A GET link for one stored original; expires after ``ttl`` seconds."""
        return self._signer.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.bucket,
                "Key": key,
                "ResponseContentDisposition": f'attachment; filename="{filename}"',
            },
            ExpiresIn=ttl,
            HttpMethod="GET",
        )

    def head(self, key: str) -> dict[str, Any]:
        try:
            return self.client.head_object(Bucket=self.bucket, Key=key)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectMissingError(key) from None
            raise

    def get(self, key: str) -> bytes:
        try:
            return _body(self.client.get_object(Bucket=self.bucket, Key=key))
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectMissingError(key) from None
            raise

    def get_head_bytes(self, key: str, n: int = 16) -> bytes:
        try:
            r = self.client.get_object(Bucket=self.bucket, Key=key, Range=f"bytes=0-{n - 1}")
            return _body(r)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectMissingError(key) from None
            raise

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def put_stream(self, key: str, stream: IO[bytes], content_type: str) -> None:
        """A large object from a file (multipart when it needs it): a client's export zip (AF28)."""
        self.client.upload_fileobj(
            stream, self.bucket, key, ExtraArgs={"ContentType": content_type}
        )

    def get_stream(self, key: str, sink: IO[bytes]) -> None:
        """Copies one object into ``sink`` without holding it in memory (AF28)."""
        try:
            self.client.download_fileobj(self.bucket, key, sink)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectMissingError(key) from None
            raise

    def keys(self, prefix: str) -> list[str]:
        """Every key under ``prefix`` (a client's export folders: few objects each)."""
        found: list[str] = []
        for page in self.client.get_paginator("list_objects_v2").paginate(
            Bucket=self.bucket, Prefix=prefix
        ):
            found.extend(obj["Key"] for obj in page.get("Contents", []))
        return found

    def exists(self, key: str) -> bool:
        try:
            self.head(key)
        except ObjectMissingError:
            return False
        return True

    def delete_object(self, key: str) -> None:
        """One object by its exact key (a missing one is not an error)."""
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def delete_prefix(self, prefix: str) -> int:
        """Delete every object under ``prefix`` (the original and its page images)."""
        removed = 0
        token = None
        while True:
            kw = {"Bucket": self.bucket, "Prefix": prefix}
            if token:
                kw["ContinuationToken"] = token
            page = self.client.list_objects_v2(**kw)
            for obj in page.get("Contents", []):
                self.client.delete_object(Bucket=self.bucket, Key=obj["Key"])
                removed += 1
            if not page.get("IsTruncated"):
                return removed
            token = page["NextContinuationToken"]

    def delete_older_than(self, prefix: str, cutoff: datetime) -> int:
        """Delete every object under ``prefix`` last written before ``cutoff``."""
        removed = 0
        for page in self.client.get_paginator("list_objects_v2").paginate(
            Bucket=self.bucket, Prefix=prefix
        ):
            for obj in page.get("Contents", []):
                if obj["LastModified"] < cutoff:
                    self.client.delete_object(Bucket=self.bucket, Key=obj["Key"])
                    removed += 1
        return removed

    def ping(self) -> None:
        self.client.head_bucket(Bucket=self.bucket)
