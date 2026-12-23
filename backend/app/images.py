import hashlib
import hmac
import io
import time
import uuid
import warnings
from pathlib import Path

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps

from .config import settings

ALLOWED = ("JPEG", "PNG", "WEBP")


def save_image(upload: UploadFile) -> str:
    """Validate an upload and store a clean copy. Returns the generated filename.

    The file is decoded and re-encoded as JPEG, which rejects anything that is not really
    an image, drops hidden payloads, and removes EXIF data such as the phone's GPS position.
    """
    data = upload.file.read(settings.max_image_bytes + 1)
    if len(data) > settings.max_image_bytes:
        raise HTTPException(413, f"Image must be under {settings.max_image_bytes // 1024 // 1024} MB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(data), formats=ALLOWED)
        # Checked from the header, before the pixels are decompressed into memory.
        if image.width * image.height > settings.max_image_pixels:
            raise HTTPException(413, "Image dimensions are too large.")
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((2048, 2048))
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(415, "Upload a valid JPEG, PNG or WebP image.") from None

    # Pixels are copied to a new image so no metadata can carry over.
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.jpg"
    clean.save(image_path(filename), "JPEG", quality=85)
    return filename


def _signature(filename: str, expires: int) -> str:
    message = f"image-link|{filename}|{expires}".encode()
    return hmac.new(settings.jwt_secret.encode(), message, hashlib.sha256).hexdigest()


def signed_url(base_url: str, filename: str) -> str:
    """A link that works in a plain <img> tag but only for 1 to 2 hours.

    Photos are private, and <img> cannot send a login token, so the permission is in the
    link itself. Expiry is on the hour so the link stays the same between page refreshes.
    """
    expires = (int(time.time()) // 3600 + 2) * 3600
    signature = _signature(filename, expires)
    return f"{base_url}api/v1/media/{filename}?expires={expires}&signature={signature}"


def link_is_valid(filename: str, expires: int, signature: str) -> bool:
    return expires > time.time() and hmac.compare_digest(
        _signature(filename, expires).encode(), signature.encode()
    )


def image_path(filename: str) -> Path:
    return settings.upload_dir / filename


def delete_images(filenames: list[str]) -> None:
    for name in filenames:
        image_path(name).unlink(missing_ok=True)
