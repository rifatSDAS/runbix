"""Helpers that keep API keys out of error messages and logs."""
import logging
import os
import re

# Query-string / header style secrets, e.g. "appid=abc123" or "api_key=abc123"
_QUERY_SECRET = re.compile(r"(?i)\b(appid|api_key|apikey|key|token)=([^&\s'\"]+)")
_SECRET_ENV_VARS = (
    "OPENWEATHER_API_KEY", "OPENROUTE_API_KEY",
    "OPENAI_API_KEY", "GEMINI_API_KEY", "GROK_API_KEY", "ANTHROPIC_API_KEY",
)
# Provider key formats, masked even when the key is not in the environment
_KEY_PATTERNS = re.compile(r"\b(sk-[A-Za-z0-9_\-]{16,}|AIza[0-9A-Za-z_\-]{30,}|xai-[A-Za-z0-9]{16,})")
_BEARER = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{8,}")


def redact_secrets(text) -> str:
    """Return text with API keys masked. Safe to call on any error message."""
    text = str(text)
    text = _QUERY_SECRET.sub(lambda m: f"{m.group(1)}=***", text)
    text = _KEY_PATTERNS.sub("***", text)
    text = _BEARER.sub(r"\1***", text)
    # Also mask the exact configured values, wherever they appear
    for name in _SECRET_ENV_VARS:
        value = os.getenv(name)
        if value and len(value) >= 8:
            text = text.replace(value, "***")
    return text


class RedactingFormatter(logging.Formatter):
    """Formatter that masks secrets in the final line, tracebacks included."""

    def format(self, record):
        return redact_secrets(super().format(record))


def install_log_redaction():
    """Apply RedactingFormatter to every handler on the root logger."""
    for handler in logging.getLogger().handlers:
        fmt = handler.formatter._fmt if handler.formatter else None
        handler.setFormatter(RedactingFormatter(fmt))
