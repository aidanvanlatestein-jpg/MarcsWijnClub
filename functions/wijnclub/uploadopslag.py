"""De bucket voor uploads in S3. Zie docs/bouwspecificatie.md, hoofdstuk 5: "Uploads zijn een risico".

De naam van de bucket komt uit de omgevingsvariabele BUCKET_UPLOADS die de CDK-stack zet. De regels (welke soort,
welke sleutel, welk type) staan in domein/uploads.py; deze module praat alleen met S3.

De link en het lezen gebruiken het adres van S3 in de eigen regio (https://<bucket>.s3.<regio>.amazonaws.com).
Dat adres staat in de CSP van de web-app (connect-src), en is dus ook het enige adres waar de browser heen mag.
"""
from __future__ import annotations

import os
from typing import Any, Dict, Optional

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

_client: Any = None


def _regio() -> str:
    return os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "eu-west-1"


def _s3() -> Any:
    global _client
    if _client is None:
        regio = _regio()
        _client = boto3.client(
            "s3",
            region_name=regio,
            endpoint_url="https://s3.{}.amazonaws.com".format(regio),
            config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
        )
    return _client


def _bucket() -> str:
    return os.environ["BUCKET_UPLOADS"]


def uploadlink(sleutel: str, type_: str, maximum: int, geldig: int) -> Dict[str, Any]:
    """Een ondertekende POST voor één bestand onder deze sleutel, van dit type en hoogstens `maximum` bytes.

    S3 weigert een ander type, een andere sleutel of een groter bestand: de voorwaarden staan in de handtekening.
    """
    post = _s3().generate_presigned_post(
        Bucket=_bucket(),
        Key=sleutel,
        Fields={"Content-Type": type_},
        Conditions=[{"Content-Type": type_}, ["content-length-range", 1, maximum]],
        ExpiresIn=geldig,
    )
    return {"url": post["url"], "velden": post["fields"]}


def grootte(sleutel: str) -> Optional[int]:
    """De grootte in bytes, of None als het bestand er niet is."""
    try:
        kop = _s3().head_object(Bucket=_bucket(), Key=sleutel)
    except ClientError as fout:
        # De functie mag niet s3:ListBucket. Dan geeft S3 voor een bestand dat er niet is 403 in plaats van 404.
        if str(fout.response.get("Error", {}).get("Code")) in ("403", "404", "NoSuchKey", "NotFound", "AccessDenied"):
            return None
        raise
    return int(kop["ContentLength"])


def lees(sleutel: str) -> bytes:
    """De inhoud als bytes. Het bestand wordt nooit uitgevoerd of geopend, alleen gelezen."""
    inhoud: bytes = _s3().get_object(Bucket=_bucket(), Key=sleutel)["Body"].read()
    return inhoud
