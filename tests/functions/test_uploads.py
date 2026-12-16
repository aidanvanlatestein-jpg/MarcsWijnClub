"""Uploads: soorten, sleutels en het type aan de inhoud. Zie domein/uploads.py en punt C4 in docs/beveiliging.md."""
import pytest

from wijnclub.domein import uploads

JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01"
PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 "


@pytest.mark.parametrize("type_", ["image/jpeg", "image/png", "image/webp"])
def test_een_foto_mag_als_jpeg_png_of_webp(type_):
    assert uploads.controleer("foto", type_) == ("foto", type_, 5 * 1024 * 1024)


@pytest.mark.parametrize(
    "soort, type_",
    [
        ("foto", "image/gif"),
        ("foto", "image/svg+xml"),
        ("foto", "image/heic"),
        ("foto", "text/html"),
        ("foto", None),
        ("spraak", "audio/mpeg"),
        ("", "image/jpeg"),
        (None, "image/jpeg"),
        (["foto"], "image/jpeg"),
    ],
)
def test_een_onbekende_soort_of_type_mag_niet(soort, type_):
    with pytest.raises(ValueError):
        uploads.controleer(soort, type_)


def test_de_server_kiest_een_nieuwe_uuid_en_de_sleutel():
    een, twee = uploads.nieuw_upload_id(), uploads.nieuw_upload_id()
    assert een != twee
    assert uploads.is_upload_id(een)
    assert uploads.sleutel(een) == "uploads/" + een


@pytest.mark.parametrize(
    "waarde",
    [
        "../web/index.html",
        "uploads/0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d",
        "0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d/../x",
        "0B5C8C1E-6A43-4B8E-9D1A-2F0A8F6C1E2D",
        "0b5c8c1e6a434b8e9d1a2f0a8f6c1e2d",
        " 0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d",
        "0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d\n",
        "",
        None,
        42,
    ],
)
def test_een_upload_id_is_alleen_een_uuid(waarde):
    assert not uploads.is_upload_id(waarde)
    with pytest.raises(ValueError):
        uploads.sleutel(waarde)


@pytest.mark.parametrize("kop, type_", [(JPEG, "image/jpeg"), (PNG, "image/png"), (WEBP, "image/webp")])
def test_het_type_komt_uit_de_inhoud(kop, type_):
    assert uploads.herken_type(kop + b"rest van het bestand") == type_


@pytest.mark.parametrize(
    "kop",
    [
        b"<svg xmlns='http://www.w3.org/2000/svg'/>",
        b"<!DOCTYPE html><html>",
        b"GIF89a\x01\x00\x01\x00",
        b"%PDF-1.7\n",
        b"RIFF\x24\x00\x00\x00WAVEfmt ",
        b"\xff\xd8",
        b"",
        b"MZ\x90\x00",
        None,
        "\xff\xd8\xff",
    ],
)
def test_iets_anders_dan_jpeg_png_of_webp_wordt_niet_herkend(kop):
    assert uploads.herken_type(kop) is None
