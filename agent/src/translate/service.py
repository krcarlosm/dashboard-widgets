"""Tradução PT-BR ⇄ EN por um modelo local servido pelo LM Studio.

O LM Studio expõe uma API compatível com a da OpenAI (`/v1/chat/completions`).
O texto nunca sai do computador: o endereço do servidor só pode ser local
(127.0.0.1, localhost ou ::1).

Alguns modelos (ex.: Gemma 4) escrevem o raciocínio antes da resposta, mesmo
com instruções para não fazê-lo. Por isso a tradução é pedida entre as tags
<translation>…</translation> e só o conteúdo delas é devolvido.
"""

from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

DEFAULT_BASE_URL = "http://127.0.0.1:1234"
DEFAULT_MODEL = "google/gemma-4-e4b"
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
MAX_TEXT_CHARS = 20_000
REQUEST_TIMEOUT = 600  # o primeiro uso pode carregar o modelo; CPUs lentas levam minutos

TARGET_NAMES = {"en": "English (en-US)", "pt": "Brazilian Portuguese (pt-BR)"}

# Exemplo fixo que ensina o formato da resposta (não usa termos do glossário).
FEW_SHOT = {
    "en": ("O relatório de falhas foi enviado ontem.", "The failure report was sent yesterday."),
    "pt": ("The failure report was sent yesterday.", "O relatório de falhas foi enviado ontem."),
}

_PT_HINTS = re.compile(
    r"[ãõçâêôáéíóúà]|\b(de|que|não|nao|para|com|uma|um|os|as|do|da|dos|das|em|no|na|é|está|foi|são|pelo|pela)\b",
    re.IGNORECASE,
)
_EN_HINTS = re.compile(
    r"\b(the|and|is|are|was|were|of|to|in|for|with|on|that|this|it|be|have|has|from|by|not)\b",
    re.IGNORECASE,
)


class TranslateError(Exception):
    """Falha com mensagem pronta para o usuário."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def detect_language(text: str) -> str:
    """'pt' ou 'en' por contagem de marcas típicas de cada idioma."""
    pt = len(_PT_HINTS.findall(text))
    en = len(_EN_HINTS.findall(text))
    return "en" if en > pt else "pt"


def validate_base_url(value: str) -> str:
    value = (value or "").strip().rstrip("/")
    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Informe o endereço completo do servidor (ex.: http://127.0.0.1:1234).")
    if parsed.hostname not in LOCAL_HOSTS:
        raise ValueError("Por segurança, só servidores locais são aceitos (127.0.0.1, localhost).")
    if parsed.path not in ("", "/v1"):
        raise ValueError("Informe só o endereço do servidor, sem caminho (ex.: http://127.0.0.1:1234).")
    return f"{parsed.scheme}://{parsed.netloc}"


def parse_glossary(entries: list[dict] | None) -> list[tuple[str, str]]:
    pairs = []
    for entry in entries or []:
        source = str(entry.get("source", "")).strip()
        target = str(entry.get("target", "")).strip()
        if source and target:
            pairs.append((source[:200], target[:200]))
    return pairs[:200]


def build_messages(text: str, target: str, system_prompt: str, glossary: list[tuple[str, str]]) -> list[dict]:
    source_lang = "pt" if target == "en" else "en"
    lines = [system_prompt.strip()] if system_prompt.strip() else []
    lines.append(
        f"Task: translate the text inside <source></source> into {TARGET_NAMES[target]}. "
        "Do not explain or comment. Your reply must be exactly <translation>TRANSLATED TEXT</translation>."
    )
    if glossary:
        lines.append(
            "Mandatory glossary (Portuguese = English). "
            + ("When translating to English, always use the English term. " if target == "en" else "When translating to Portuguese, always use the Portuguese term. ")
            + "If a side lists alternatives separated by 'ou' or 'or', use the first one."
        )
        lines.extend(f"- {pt} = {en}" for pt, en in glossary)
    example_in, example_out = FEW_SHOT[target]
    return [
        {"role": "system", "content": "\n".join(lines)},
        {"role": "user", "content": f"<source>{example_in}</source>"},
        {"role": "assistant", "content": f"<translation>{example_out}</translation>"},
        {"role": "user", "content": f"<source>{text}</source>"},
    ]


_TAGGED = re.compile(r"<translation>(.*?)</translation>", re.DOTALL | re.IGNORECASE)
_THINK = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


def extract_translation(content: str) -> str:
    content = _THINK.sub("", content or "")
    matches = _TAGGED.findall(content)
    if matches:
        return matches[-1].strip("\n").strip()
    # Tag aberta e não fechada (resposta cortada): usa o que veio depois dela.
    opened = content.lower().rfind("<translation>")
    if opened >= 0:
        return content[opened + len("<translation>") :].strip()
    return content.strip()


@dataclass
class TranslateSettings:
    path: Path

    def load(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    @property
    def base_url(self) -> str:
        value = self.load().get("baseUrl")
        try:
            return validate_base_url(value) if value else DEFAULT_BASE_URL
        except ValueError:
            return DEFAULT_BASE_URL

    def update(self, base_url: str | None) -> None:
        data = self.load()
        if base_url is not None:
            if base_url.strip():
                data["baseUrl"] = validate_base_url(base_url)
            else:
                data.pop("baseUrl", None)  # vazio volta ao padrão
        self.path.write_text(json.dumps(data), encoding="utf-8")

    def to_dict(self) -> dict:
        return {"baseUrl": self.base_url, "defaultBaseUrl": DEFAULT_BASE_URL, "defaultModel": DEFAULT_MODEL}


def _request(base_url: str, path: str, body: dict | None = None, timeout: float = 10) -> dict:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    request = urllib.request.Request(
        f"{base_url}{path}",
        data=data,
        method="POST" if body is not None else "GET",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            payload = json.loads(exc.read().decode("utf-8") or "{}")
            error = payload.get("error")
            detail = error.get("message", "") if isinstance(error, dict) else str(error or "")
        except Exception:
            pass
        raise TranslateError(f"O LM Studio recusou o pedido (HTTP {exc.code}). {detail}".strip()) from exc
    except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as exc:
        reason = getattr(exc, "reason", exc)
        if isinstance(reason, TimeoutError) or "timed out" in str(reason):
            raise TranslateError("O LM Studio demorou demais para responder. Tente um texto menor.", 504) from exc
        raise TranslateError(
            f"O LM Studio não está respondendo em {base_url}. Abra o LM Studio e inicie o servidor local (Developer → Start Server).",
            503,
        ) from exc


def list_models(base_url: str) -> list[dict]:
    # A API própria do LM Studio informa se o modelo está carregado; a da OpenAI, não.
    try:
        items = _request(base_url, "/api/v0/models").get("data")
    except TranslateError as exc:
        if exc.status == 503:
            raise
        items = None
    if not isinstance(items, list):
        items = _request(base_url, "/v1/models").get("data", [])
    models = []
    for item in items:
        model_id = item.get("id")
        if not model_id or item.get("type") == "embeddings" or "embed" in model_id:
            continue
        models.append({"id": model_id, "loaded": item.get("state") == "loaded" if "state" in item else None})
    return models


def translate(
    base_url: str,
    model: str,
    text: str,
    target: str = "auto",
    system_prompt: str = "",
    glossary: list[dict] | None = None,
) -> dict:
    text = (text or "").strip()
    if not text:
        raise TranslateError("Não há texto para traduzir.", 400)
    if len(text) > MAX_TEXT_CHARS:
        raise TranslateError(f"Texto longo demais ({len(text)} caracteres). Traduza até {MAX_TEXT_CHARS} por vez.", 400)
    if target not in ("auto", "en", "pt"):
        raise TranslateError("Idioma de destino inválido.", 400)
    model = (model or DEFAULT_MODEL).strip()

    resolved = target if target != "auto" else ("en" if detect_language(text) == "pt" else "pt")
    messages = build_messages(text, resolved, system_prompt, parse_glossary(glossary))
    started = time.monotonic()
    payload = _request(
        base_url,
        "/v1/chat/completions",
        {
            "model": model,
            "messages": messages,
            "temperature": 0.2,
            # Espaço para o raciocínio que alguns modelos escrevem antes da resposta.
            "max_tokens": min(8192, 1024 + len(text)),
            "stream": False,
        },
        timeout=REQUEST_TIMEOUT,
    )
    try:
        content = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise TranslateError("Resposta inesperada do LM Studio.") from exc
    translation = extract_translation(content)
    if not translation:
        raise TranslateError("O modelo não devolveu uma tradução. Tente novamente.")
    return {
        "translation": translation,
        "target": resolved,
        "model": payload.get("model", model),
        "seconds": round(time.monotonic() - started, 1),
    }
