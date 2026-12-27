"""Capture conditions: what a scanner or a phone does to a clean page (rotation, blur, shadow,
noise, JPEG, perspective, resolution)."""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


class UnknownVariantError(ValueError):
    def __init__(self, variant: object) -> None:
        super().__init__(f"unknown variant {variant}")


_BG = 70


def _to_bgr(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR) if img.ndim == 2 else img


def with_margin(img: np.ndarray, frac: float = 0.07, bg: int = _BG) -> np.ndarray:
    h, w = img.shape[:2]
    py, px = int(h * frac), int(w * frac)
    return cv2.copyMakeBorder(img, py, py, px, px, cv2.BORDER_CONSTANT, value=(bg, bg, bg))


def rotate_scan(img: np.ndarray, angle: float) -> np.ndarray:
    """Scanner-style skew: rotated in the same frame, corners filled white."""
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def rotate_photo(img: np.ndarray, angle: float) -> np.ndarray:
    """Page lying slightly crooked on a dark surface."""
    padded = with_margin(_to_bgr(img), 0.08)
    h, w = padded.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(padded, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(_BG,) * 3)


def blur(img: np.ndarray, sigma: float = 1.3) -> np.ndarray:
    blurred: np.ndarray = cv2.GaussianBlur(img, (0, 0), sigma)
    return blurred


def shadow(img: np.ndarray, strength: float = 0.5) -> np.ndarray:
    """Diagonal illumination gradient: bright top-left, dark bottom-right."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = (xx / w + yy / h) / 2
    gain = 1.0 - strength * t
    out = img.astype(np.float32) * (gain if img.ndim == 2 else gain[..., None])
    shaded: np.ndarray = np.clip(out, 0, 255).astype(np.uint8)
    return shaded


def noisy(img: np.ndarray, rng: np.random.Generator, sigma: float = 10.0) -> np.ndarray:
    out = img.astype(np.float32) + rng.normal(0, sigma, img.shape).astype(np.float32)
    return np.clip(out, 0, 255).astype(np.uint8)


def perspective(img: np.ndarray, rng: np.random.Generator, max_shift: float = 0.04) -> np.ndarray:
    """Phone photo taken from an angle, page on a dark surface."""
    padded = with_margin(_to_bgr(img), 0.09)
    h, w = padded.shape[:2]
    src = np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float32)
    shifts = rng.uniform(-max_shift, max_shift, (4, 2)) * np.array([w, h], dtype=np.float32)
    dst = (src + shifts).astype(np.float32)
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(padded, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(_BG,) * 3)


def rescale(img: np.ndarray, factor: float) -> np.ndarray:
    """Another capture resolution: 0.7 of the 150 dpi render is about 105 dpi."""
    h, w = img.shape[:2]
    size = (max(1, round(w * factor)), max(1, round(h * factor)))
    return cv2.resize(img, size, interpolation=cv2.INTER_AREA if factor < 1 else cv2.INTER_CUBIC)


@dataclass(frozen=True)
class Capture:
    """One capture condition, applied in this order: scale, rotation (as a scan in the same frame,
    or as a photo of the page on a dark surface), perspective, shadow, blur, noise, JPEG."""

    name: str
    scale: float = 1.0
    rotate: float = 0.0
    photo: bool = False
    perspective: float = 0.0
    shadow: float = 0.0
    blur: float = 0.0
    noise: float = 0.0
    quality: int = 85


# Capture conditions of the full golden set beyond the seven classic VARIANTS (Q11).
CAPTURES = (
    Capture("rot_m2_scan", rotate=-2.0, quality=90),
    Capture("rot_p3_photo", rotate=3.0, photo=True, quality=80),
    Capture("blur_strong", blur=1.8),
    Capture("noise_light", noise=6.0, quality=60),
    Capture("jpeg_q20", quality=20),
    Capture("scale_70", scale=0.7),
    Capture("scale_130", scale=1.3),
    Capture("perspective_strong", perspective=0.06, quality=80),
    Capture("shadow_strong", shadow=0.65),
    Capture(
        "phone_mix",
        rotate=-2.0,
        photo=True,
        perspective=0.03,
        shadow=0.35,
        blur=0.8,
        noise=5.0,
        quality=70,
    ),
)


_CAPTURES = {c.name: c for c in CAPTURES}


def apply_capture(base: np.ndarray, cap: Capture, rng: np.random.Generator) -> bytes:
    img = rescale(base, cap.scale) if cap.scale != 1.0 else base
    if cap.rotate and cap.photo:
        img = rotate_photo(img, cap.rotate)
    elif cap.rotate:
        img = rotate_scan(img, cap.rotate)
    if cap.perspective:
        img = perspective(img, rng, cap.perspective)
    if cap.shadow:
        img = shadow(img, cap.shadow)
    if cap.blur:
        img = blur(img, cap.blur)
    if cap.noise:
        img = noisy(img, rng, cap.noise)
    return encode(img, "jpg", cap.quality)


def encode(img: np.ndarray, fmt: str, quality: int = 85) -> bytes:
    if fmt == "png":
        ok, buf = cv2.imencode(".png", img)
    else:
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    assert ok
    return buf.tobytes()


def make_variant(base: np.ndarray, variant: str, seed: str) -> tuple[bytes, str]:
    """Returns (file bytes, extension) for one image variant of a clean render."""
    rng = np.random.default_rng(abs(hash_seed(seed)) % (2**32))
    if variant == "clean":
        return encode(base, "png"), "png"
    if variant == "rot_p5":
        return encode(rotate_scan(base, 5.0), "jpg", 85), "jpg"
    if variant == "rot_m5_photo":
        return encode(rotate_photo(base, -5.0), "jpg", 80), "jpg"
    if variant == "blur":
        return encode(blur(base, 1.2), "jpg", 85), "jpg"
    if variant == "shadow":
        return encode(shadow(base, 0.5), "jpg", 85), "jpg"
    if variant == "noisy_jpeg":
        return encode(noisy(base, rng, 10.0), "jpg", 35), "jpg"
    if variant == "perspective":
        return encode(perspective(base, rng), "jpg", 80), "jpg"
    if variant in _CAPTURES:
        return apply_capture(base, _CAPTURES[variant], rng), "jpg"
    raise UnknownVariantError(variant)


def hash_seed(text: str) -> int:
    """Stable (process-independent) string hash for seeding."""
    h = 1469598103934665603
    for b in text.encode():
        h = ((h ^ b) * 1099511628211) % (1 << 64)
    return h
