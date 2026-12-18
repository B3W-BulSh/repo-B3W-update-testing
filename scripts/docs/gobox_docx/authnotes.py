"""Curated notes on authorization that is done inside the action method instead of by
an attribute. Each note cites file:line and carries anchor snippets; ``check_anchors``
(used by the tests) fails when a snippet is no longer inside the cited line range."""
from __future__ import annotations

from dataclasses import dataclass

from . import sources as src

CTRL = "backend/SelfStorageSystem/Controllers/"
MEDIA = CTRL + "MediaController.cs"


@dataclass(frozen=True)
class Anchor:
    file: str
    first: int
    last: int
    snippet: str


@dataclass(frozen=True)
class Note:
    method: str
    route: str
    text: str
    anchors: tuple[Anchor, ...]

    @property
    def cite(self) -> str:
        a = self.anchors
        return f"{a[0].file.rsplit('/', 1)[-1]}:{min(x.first for x in a)}-{max(x.last for x in a)}"


NOTES = (
    Note("post", "/api/v1/webhooks/sepay",
         "the SePay API key must be sent in the X-Api-Key header, or in the Authorization header as "
         "\"Apikey <key>\" or \"Bearer <key>\" (constant-time comparison); 503 Payment.WebhookNotConfigured "
         "when the key is not configured on the server; 401 Payment.InvalidWebhookApiKey when it is missing "
         "or invalid.",
         (Anchor(CTRL + "WebhooksV1Controller.cs", 30, 38, "Payment.WebhookNotConfigured"),
          Anchor(CTRL + "WebhooksV1Controller.cs", 40, 44, "Payment.InvalidWebhookApiKey"),
          Anchor(CTRL + "WebhooksV1Controller.cs", 54, 54, 'Request.Headers["X-Api-Key"]'),
          Anchor(CTRL + "WebhooksV1Controller.cs", 66, 67, '.Replace("Apikey "'))),
    Note("post", "/api/customer/payments/sepay-webhook",
         "the SePay API key must be sent in the X-Api-Key header, or in the Authorization header as "
         "\"Apikey <key>\" or \"Bearer <key>\" (constant-time comparison); 503 when the key is not configured "
         "on the server (\"Webhook service unconfigured.\"); 401 when it is missing or invalid.",
         (Anchor(CTRL + "CustomerPaymentsController.cs", 63, 71, "Webhook service unconfigured."),
          Anchor(CTRL + "CustomerPaymentsController.cs", 75, 75, 'Request.Headers["X-Api-Key"]'),
          Anchor(CTRL + "CustomerPaymentsController.cs", 91, 92, '.Replace("Apikey "'),
          Anchor(CTRL + "CustomerPaymentsController.cs", 101, 103, "Invalid SePay API Key or signature."))),
    Note("post", "/api/v1/dev/sepay/simulate-paid/{invoiceId}",
         "returns 404 outside the Development environment; requires an authenticated customer identity "
         "(401 Auth.UserTokenInvalid) and the Customer role (403 Auth.Forbidden); the invoice must belong to "
         "the caller (403 Payment.Forbidden).",
         (Anchor(CTRL + "DevPaymentsController.cs", 34, 35, "environment.IsDevelopment()"),
          Anchor(CTRL + "DevPaymentsController.cs", 37, 38, "Auth.UserTokenInvalid"),
          Anchor(CTRL + "DevPaymentsController.cs", 40, 41, "User.IsInRole(RoleConstants.Customer)"),
          Anchor(CTRL + "DevPaymentsController.cs", 50, 51, "Payment.Forbidden"))),
    Note("get", "/uploads/{filePath}",
         "public only when the file is the image of a catalogue unit; otherwise an unauthenticated request "
         "gets a challenge (401) and an authenticated user gets 403 unless allowed: Admin and Business "
         "Operations Manager roles pass; other users need the file to be linked to their own record, to "
         "their upload (path segment /u<userId>/) or to a facility they are assigned to.",
         (Anchor(MEDIA, 141, 142, "Challenge()"),
          Anchor(MEDIA, 143, 145, "Forbid()"),
          Anchor(MEDIA, 170, 175, "IsInRole"),
          Anchor(MEDIA, 241, 242, "/u{userId.Value}/"))),
    Note("get", "/api/v1/reservations/{reservationId}/coverage",
         "the class attribute admits Customer and Staff roles; inside the method a customer sees only their "
         "own reservation, and Staff only a reservation assigned to them (AssignedStaffId) at a facility where "
         "they hold a current staff assignment; otherwise 404.",
         (Anchor(CTRL + "BookingCoverageController.cs", 20, 20, 'User.IsInRole("Staff")'),
          Anchor(CTRL + "BookingCoverageController.cs", 22, 24, "r.AssignedStaffId == id"))),
)


def by_route() -> dict[tuple[str, str], Note]:
    return {(n.method, n.route): n for n in NOTES}


def check_anchors() -> list[str]:
    """Problems found: anchors that are not inside their cited line range."""
    problems = []
    for n in NOTES:
        for a in n.anchors:
            lines = src.read(src.ROOT / a.file).split("\n")
            chunk = "\n".join(lines[a.first - 1:a.last])
            if a.snippet not in chunk:
                problems.append(f"{a.file}:{a.first}-{a.last}: anchor {a.snippet!r} not found")
    return problems
