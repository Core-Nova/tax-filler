"""CY14: the per-country worker image carries only its country's OCR data."""

import re
from pathlib import Path

DOCKERFILE = (Path(__file__).resolve().parents[1] / "Dockerfile").read_text(encoding="utf-8")


def stages() -> dict[str, str]:
    parts = re.split(r"^FROM .* AS (\S+)\s*$", DOCKERFILE, flags=re.M)
    return dict(zip(parts[1::2], parts[2::2], strict=True))


def test_the_default_image_is_still_the_last_stage():
    assert list(stages())[-1] == "runtime"


def test_worker_bg_has_only_bul_eng_osd_and_the_bg_templates():
    body = stages()["worker-bg"]
    copied = set(re.findall(r"/app/tessdata/(\w+)\.traineddata", body))
    assert copied == {"bul", "eng", "osd"}
    assert "/app/rulepacks/BG" in body
    assert "SCAN_COUNTRY=BG" in body
    assert 'CMD ["python", "-m", "docscan.worker"]' in body


def test_worker_bg_does_not_copy_the_whole_app_or_tessdata_directory():
    body = stages()["worker-bg"]
    assert not re.search(r"/app /app\s", body)
    assert not re.search(r"/app/tessdata /app/tessdata", body)
