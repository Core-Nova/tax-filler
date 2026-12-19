from docscan.pipeline.engine import scan

from .conftest import FIXTURES


def test_ocr_path_exposes_the_straightened_pages_the_fields_refer_to():
    path = FIXTURES / "sb_45_5.standard.00.noisy_jpeg.jpg"
    result = scan(path.read_bytes())
    assert result.source == "ocr"
    assert len(result.prepared_pages) == result.page_count == 1
    assert result.prepared_pages[0].ndim == 2
    assert "prepared_pages" not in result.to_dict()


def test_text_layer_path_has_no_prepared_pages():
    result = scan((FIXTURES / "sb_45_5.standard.00.pdf").read_bytes())
    assert result.source == "text_layer"
    assert result.prepared_pages == []
