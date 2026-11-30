"""De Content-Security-Policy en de Permissions-Policy van de web-app (punt B6 in docs/beveiliging.md).

Zonder CDK, zodat de browsertests in tests/web precies dezelfde headers op hun testserver zetten als
CloudFront. Zo breekt een latere wijziging de CSP niet ongemerkt.
"""
from __future__ import annotations

from typing import Iterable


def cognito_adres(regio: str) -> str:
    """Het adres waar de web-app met Cognito praat (InitiateAuth en de rest)."""
    return "https://cognito-idp.{}.amazonaws.com".format(regio)


def csp(regio: str, extra_connect: Iterable[str] = ()) -> str:
    """Alleen de eigen herkomst, plus Cognito voor het inloggen. Geen 'unsafe-inline' en geen 'unsafe-eval'.

    - img-src blob: en data: voor de foto die Marc kiest;
    - connect-src: de eigen herkomst (de API onder /api) en Cognito; de bucket voor uploads komt erbij
      met het etiket (extra_connect);
    - frame-ancestors 'none': de app staat nooit in een frame van een ander.
    """
    connect = " ".join(["'self'", cognito_adres(regio), *extra_connect])
    return "; ".join(
        [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' blob: data:",
            "font-src 'self'",
            "connect-src {}".format(connect),
            "object-src 'none'",
            "frame-ancestors 'none'",
            "base-uri 'self'",
            "form-action 'self'",
        ]
    )


# Camera en microfoon alleen voor de eigen pagina (de foto van het etiket, straks het spraakbericht); de rest uit.
PERMISSIONS_POLICY = ", ".join(
    [
        "camera=(self)",
        "microphone=(self)",
        "geolocation=()",
        "payment=()",
        "usb=()",
        "bluetooth=()",
        "serial=()",
        "hid=()",
        "midi=()",
        "magnetometer=()",
        "gyroscope=()",
        "accelerometer=()",
        "display-capture=()",
        "browsing-topics=()",
    ]
)
