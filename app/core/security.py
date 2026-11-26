from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
"""Password hashing and JWTs. Farmer and admin tokens never share a secret."""

ALGORITHM = "HS256"
ADMIN_AUDIENCE = "admin"
FARMER_AUDIENCE = "farmer"
# A refresh token is never accepted where an access token is expected.
FARMER_REFRESH_AUDIENCE = "farmer_refresh"
MIN_PASSWORD_LENGTH = 12
# Far short of any real secret; refuses a placeholder like "changeme".
MIN_SECRET_LENGTH = 32

_hasher = PasswordHasher()
# Verified when the username does not exist, so a miss costs the same time as
# a wrong password and does not reveal which usernames are real.
_DUMMY_HASH = _hasher.hash("oryza-mind-dummy-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def create_token(subject: str, 
                 audience: str, 
                 secret: str, 
                 minutes: int,
                 extra: dict | None = None
                 ) -> tuple[str, int]:
    
    now = datetime.now(timezone.utc)
    
    claims = {**(extra or {}), 
              "sub": subject, 
              "aud": audience, 
              "iat": now,
              "exp": now + timedelta(minutes=minutes)
              }
    
    return jwt.encode(claims, secret, algorithm=ALGORITHM), minutes * 60


def decode_token(token: str, 
                 audience: str, 
                 secret: str
                 ) -> dict:
    
    """Raises jwt.InvalidTokenError on a bad signature, audience or expiry."""
    return jwt.decode(
        token, 
        secret, 
        algorithms=[ALGORITHM], 
        audience=audience,
        options={"require": ["sub", "aud", "exp"]},
    )


def check_secret(name: str, value: str | None) -> str:
    if not value or len(value) < MIN_SECRET_LENGTH:
        raise RuntimeError(
            f"{name} must be set to at least {MIN_SECRET_LENGTH} characters when MONGO_URI is set. "
            'Generate one with: python -c "import secrets; print(secrets.token_urlsafe(48))"'
        )
    return value
