"""The firm-wide export's bytes (AF27) stay bounded in memory: files reach the archive through
streams and chunked copies, never as whole objects. A fake object store records how it is used."""

from __future__ import annotations

import hashlib
import io
import json
import uuid
import zipfile
from datetime import UTC, datetime

from docscan.firm import firm_export_build
from docscan.firm.firm_export import zip_key
from docscan.firm.firm_export_build import ArchiveWriter

FIRM = str(uuid.UUID(int=1))
EXPORT = str(uuid.UUID(int=900))
CLIENTS = (str(uuid.UUID(int=11)), str(uuid.UUID(int=12)))
MOMENT = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
WRITE_CHUNK = 64 * 1024


class FakeStorage:
    """Objects in a dict. ``get_stream`` writes in chunks of WRITE_CHUNK and ``put_stream`` reads
    in chunks; whole-object ``get``/``put`` are recorded by key and size."""

    prefix = "test/"

    def __init__(self):
        self.objects: dict[str, bytes] = {}
        self.whole_gets: list[str] = []
        self.whole_puts: list[tuple[str, int]] = []
        self.largest_write = 0
        self.largest_read = 0

    def put(self, key, data, content_type):
        self.whole_puts.append((key, len(data)))
        self.objects[key] = bytes(data)

    def get(self, key):
        self.whole_gets.append(key)
        return self.objects[key]

    def put_stream(self, key, stream, content_type):
        assert not isinstance(stream, (bytes, bytearray))
        out = io.BytesIO()
        chunk = stream.read(WRITE_CHUNK)
        while chunk:
            self.largest_read = max(self.largest_read, len(chunk))
            out.write(chunk)
            chunk = stream.read(WRITE_CHUNK)
        self.objects[key] = out.getvalue()

    def get_stream(self, key, sink):
        data = self.objects[key]
        for start in range(0, len(data), WRITE_CHUNK):
            piece = data[start : start + WRITE_CHUNK]
            self.largest_write = max(self.largest_write, len(piece))
            sink.write(piece)


def file_row(n: int, client: str, data: bytes, storage: FakeStorage) -> dict:
    key = f"test/firm-files/{FIRM}/{n}"
    storage.objects[key] = data
    return {
        "id": uuid.UUID(int=1000 + n), "entity_id": None, "year": 2026, "kind": "contracts",
        "period": None, "name": f"file-{n}.bin", "content_type": "application/octet-stream",
        "size": len(data), "storage_key": key, "client_id": client,
    }  # fmt: skip


def test_files_go_through_streams_and_the_spool_spills_to_disk(monkeypatch):
    monkeypatch.setattr(firm_export_build, "SPOOL_BYTES", 256 * 1024)  # much less than a file
    storage = FakeStorage()
    # incompressible made-up bytes, the same on every run
    blobs = [hashlib.shake_256(bytes([n])).digest(3 * 1024 * 1024 + n) for n in range(3)]
    rows = {
        CLIENTS[0]: [file_row(0, CLIENTS[0], blobs[0], storage)],
        CLIENTS[1]: [file_row(n, CLIENTS[1], blobs[n], storage) for n in (1, 2)],
    }
    writer = ArchiveWriter(storage)
    for client in CLIENTS:
        files, size = writer.stage((FIRM, EXPORT, client), rows[client])
        assert (files, size) == (len(rows[client]), sum(r["size"] for r in rows[client]))
    job = {"firm_id": FIRM, "id": EXPORT, "left_out": 1}
    built = writer.assemble(job, list(CLIENTS), MOMENT)

    # whole objects: only the small per-client manifest lines, never a file or an archive
    assert all(key.endswith(".json") for key in storage.whole_gets)
    assert all(key.endswith(".json") and size < 4096 for key, size in storage.whole_puts)
    assert storage.largest_write <= WRITE_CHUNK
    assert storage.largest_read <= WRITE_CHUNK

    archive = storage.objects[zip_key(storage, FIRM, EXPORT)]
    assert built["size"] == len(archive)
    assert built["sha256"] == hashlib.sha256(archive).hexdigest()
    assert built["file_count"] == 3
    zf = zipfile.ZipFile(io.BytesIO(archive))
    manifest = json.loads(zf.read("manifest.json"))
    assert manifest["clientsLeftOut"] == 1
    assert manifest["generatedAt"] == "2026-12-01T10:00:00.000Z"
    entries = [f for c in manifest["clients"] for f in c["files"]]
    assert [zf.read(f["path"]) for f in entries] == blobs
    assert [f["sha256"] for f in entries] == [hashlib.sha256(b).hexdigest() for b in blobs]
    assert all(f["path"].startswith(f"clients/{f_client}/files/") for f, f_client in
               zip(entries, (CLIENTS[0], CLIENTS[1], CLIENTS[1]), strict=True))  # fmt: skip


def test_staging_a_client_again_replaces_it():
    """A retried client overwrites its staging objects: the archive holds it once."""
    storage = FakeStorage()
    row = file_row(0, CLIENTS[0], b"made-up bytes", storage)
    writer = ArchiveWriter(storage)
    writer.stage((FIRM, EXPORT, CLIENTS[0]), [row])
    writer.stage((FIRM, EXPORT, CLIENTS[0]), [row])
    writer.assemble({"firm_id": FIRM, "id": EXPORT, "left_out": 0}, [CLIENTS[0]], MOMENT)
    zf = zipfile.ZipFile(io.BytesIO(storage.objects[zip_key(storage, FIRM, EXPORT)]))
    assert len([n for n in zf.namelist() if n != "manifest.json"]) == 1
