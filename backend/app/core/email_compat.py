"""Permit internal-network email domains.

`email-validator` (used by Pydantic's EmailStr) rejects RFC 6761 special-use
domains outright, so perfectly ordinary intranet addresses like
`admin@biomass.local` fail validation with a confusing message.

This is an internally-deployed admin tool where such addresses are legitimate,
so we drop just the private-network names from the block list. `example`,
`invalid`, `test` and `onion` stay blocked.

Imported for its side effect by app.core.config, before any model is built.
"""

from __future__ import annotations

_INTERNAL_DOMAINS = ("local", "internal", "home.arpa", "lan", "intranet")


def allow_internal_domains() -> None:
    try:
        import email_validator
    except ImportError:  # pragma: no cover
        return

    blocked = getattr(email_validator, "SPECIAL_USE_DOMAIN_NAMES", None)
    if not isinstance(blocked, list):
        return
    for name in _INTERNAL_DOMAINS:
        if name in blocked:
            blocked.remove(name)


allow_internal_domains()
