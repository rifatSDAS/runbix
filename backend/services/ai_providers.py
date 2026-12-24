"""AI provider clients: Ollama, OpenAI-compatible (openai, gemini, grok) and Anthropic.

Keys and model names come from the environment (.env). Nothing is hard-coded
except the public base URLs, which can be overridden with <PROVIDER>_BASE_URL.
"""
import os

import requests

DEFAULT_PROVIDER = "ollama"
PROVIDERS = ("ollama", "openai", "gemini", "grok", "anthropic")

# Base URLs from each provider's documentation:
#   OpenAI  https://platform.openai.com/docs/api-reference
#   Gemini  https://ai.google.dev/gemini-api/docs/openai
#   Grok    https://docs.x.ai/api/integrations
_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/",
    "grok": "https://api.x.ai/v1",
}
_ENV_PREFIX = {"openai": "OPENAI", "gemini": "GEMINI", "grok": "GROK", "anthropic": "ANTHROPIC"}


class AIUnavailableError(Exception):
    """The AI provider timed out or failed. The message is safe to show to users."""

    def __init__(self, message="The AI assistant is unavailable right now (timeout or error). Please try again later."):
        super().__init__(message)


class AIConfigError(Exception):
    """The selected AI provider is not configured. The message is safe to show."""


def provider_name():
    name = (os.getenv("AI_PROVIDER") or DEFAULT_PROVIDER).strip().lower()
    if name not in PROVIDERS:
        raise AIConfigError(
            f"Unknown AI_PROVIDER '{name}'. Use one of: {', '.join(PROVIDERS)}."
        )
    return name


def cloud_settings(name):
    """Return (api_key, model) for a cloud provider or raise AIConfigError."""
    prefix = _ENV_PREFIX[name]
    key = (os.getenv(f"{prefix}_API_KEY") or "").strip()
    model = (os.getenv(f"{prefix}_MODEL") or "").strip()
    missing = [v for v, ok in ((f"{prefix}_API_KEY", key), (f"{prefix}_MODEL", model)) if not ok]
    if missing:
        raise AIConfigError(
            f"AI_PROVIDER={name} needs {' and '.join(missing)} in .env. "
            "Set it and restart the backend."
        )
    return key, model


def _timeout():
    return float(os.getenv("AI_TIMEOUT", "60"))


def complete(system, user, json_mode=False, max_tokens=500, temperature=0.7):
    """Send one chat turn to a cloud provider and return the reply text."""
    name = provider_name()
    key, model = cloud_settings(name)
    if name == "anthropic":
        return _anthropic(key, model, system, user, max_tokens, temperature)
    return _openai_compatible(name, key, model, system, user, json_mode, max_tokens, temperature)


def _openai_compatible(name, key, model, system, user, json_mode, max_tokens, temperature):
    from openai import OpenAI

    base_url = os.getenv(f"{_ENV_PREFIX[name]}_BASE_URL") or _BASE_URLS[name]
    client = OpenAI(api_key=key, base_url=base_url, timeout=_timeout(), max_retries=1)
    kwargs = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": temperature,
    }
    # Newer OpenAI models reject max_tokens; max_completion_tokens is accepted
    # by OpenAI, and Gemini and Grok both document max_tokens.
    kwargs["max_completion_tokens" if name == "openai" else "max_tokens"] = max_tokens
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}
    resp = client.chat.completions.create(**kwargs)
    return (resp.choices[0].message.content or "").strip()


def _anthropic(key, model, system, user, max_tokens, temperature):
    import anthropic

    client = anthropic.Anthropic(
        api_key=key, base_url=os.getenv("ANTHROPIC_BASE_URL") or None,
        timeout=_timeout(), max_retries=1,
    )
    resp = client.messages.create(
        model=model, max_tokens=max_tokens, temperature=temperature,
        system=system, messages=[{"role": "user", "content": user}],
    )
    return "".join(b.text for b in resp.content if getattr(b, "type", "") == "text").strip()
