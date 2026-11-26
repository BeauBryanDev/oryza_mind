from __future__ import annotations

import re

DEFAULT_COUNTRY = "57"
_E164 = re.compile(r"^\+[1-9]\d{7,14}$")


class InvalidPhoneError(ValueError):
    pass

# Normalized Colombian Cellphone numbers.
def normalize_phone(raw: str, 
                    default_country: str = DEFAULT_COUNTRY
                    ) -> str:
    """'310 2270599', '3102270599' and '+57 310 227 0599' -> '+573102270599'."""
    text = (raw or "").strip()
    international = text.startswith("+") or text.startswith("00")
    digits = re.sub(r"\D", "", text)
    if text.startswith("00"):
        digits = digits[2:]

    if not international:
        # A Colombian mobile is 10 digits starting with 3. Typed with the
        # country code but no plus, it is 12 digits starting 573.
        if default_country == "57" and len(digits) == 12 and digits.startswith("573"):
            digits = digits[2:]
        if default_country == "57" and not (len(digits) == 10 and digits.startswith("3")):
            raise InvalidPhoneError("A Colombian mobile number has 10 digits and starts with 3.")
        
        digits = default_country + digits

    phone = "+" + digits
    
    if not _E164.match(phone):
        
        raise InvalidPhoneError("Not a valid phone number.")
    
    if phone.startswith("+57") and not (len(phone) == 13 and phone[3] == "3"):
        raise InvalidPhoneError("A Colombian mobile number has 10 digits and starts with 3.")
    
    return phone
