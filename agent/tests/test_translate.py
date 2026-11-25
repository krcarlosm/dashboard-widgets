"""Tradutor (LM Studio). Usa um servidor falso local: nenhum modelo é chamado."""

import http.server
import json
import socket
import threading

import pytest

from src.translate import service
from src.translate.service import build_messages, detect_language, extract_translation, validate_base_url


class FakeLMStudio(http.server.BaseHTTPRequestHandler):
    requests: list = []
    reply = "Thinking about it...<translation>The deadline was moved to Friday.</translation>"

    def log_message(self, *args):
        pass

    def _send(self, payload, status=200):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/v0/models":
            self._send({"data": [
                {"id": "google/gemma-4-e4b", "type": "vlm", "state": "loaded"},
                {"id": "text-embedding-nomic", "type": "embeddings", "state": "not-loaded"},
            ]})
        else:
            self._send({}, 404)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        FakeLMStudio.requests.append(body)
        self._send({"model": body["model"], "choices": [{"message": {"content": FakeLMStudio.reply}}]})


@pytest.fixture
def lmstudio(agent, client, auth):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FakeLMStudio)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    FakeLMStudio.requests = []
    url = f"http://127.0.0.1:{server.server_address[1]}"
    assert client.put("/translate/settings", json={"baseUrl": url}, headers=auth).status_code == 200
    yield url
    server.shutdown()
    client.put("/translate/settings", json={"baseUrl": ""}, headers=auth)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def test_detecta_idioma():
    assert detect_language("O computador não liga e a bateria está descarregada.") == "pt"
    assert detect_language("The microwave does not turn on and the board is burnt.") == "en"


def test_extrai_traducao_ignorando_raciocinio():
    assert extract_translation("The user wants...<translation>\nHello\n</translation>") == "Hello"
    assert extract_translation("<think>hmm</think>Olá") == "Olá"
    assert extract_translation("reasoning <translation>Cortado no fim") == "Cortado no fim"


def test_so_aceita_servidor_local():
    assert validate_base_url("http://127.0.0.1:1234/") == "http://127.0.0.1:1234"
    assert validate_base_url("http://localhost:1234/v1") == "http://localhost:1234"
    for bad in ("http://example.com:1234", "ftp://127.0.0.1", "http://127.0.0.1:1234/outra"):
        with pytest.raises(ValueError):
            validate_base_url(bad)


def test_prompt_inclui_glossario_e_direcao():
    messages = build_messages("texto", "en", "Use a formal register.", [("prazo", "deadline")])
    system = messages[0]["content"]
    assert "Use a formal register." in system
    assert "English (en-US)" in system
    assert "- prazo = deadline" in system
    assert messages[-1]["content"] == "<source>texto</source>"


def test_traduz_pelo_lm_studio(client, auth, lmstudio):
    response = client.post(
        "/translate",
        json={
            "text": "O prazo foi adiado para sexta-feira.",
            "systemPrompt": "Formal tone.",
            "glossary": [{"source": "prazo", "target": "deadline"}],
        },
        headers=auth,
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["translation"] == "The deadline was moved to Friday."
    assert data["target"] == "en"
    sent = FakeLMStudio.requests[-1]
    assert sent["model"] == service.DEFAULT_MODEL
    assert sent["temperature"] == 0.2
    assert "- prazo = deadline" in sent["messages"][0]["content"]


def test_lista_modelos_sem_embeddings(client, auth, lmstudio):
    data = client.get("/translate/models", headers=auth).json()
    assert data["items"] == [{"id": "google/gemma-4-e4b", "loaded": True}]


def test_servidor_desligado_explica_o_que_fazer(client, auth):
    url = f"http://127.0.0.1:{free_port()}"
    client.put("/translate/settings", json={"baseUrl": url}, headers=auth)
    try:
        response = client.post("/translate", json={"text": "Olá"}, headers=auth)
        assert response.status_code == 503
        assert "LM Studio" in response.json()["detail"]
    finally:
        client.put("/translate/settings", json={"baseUrl": ""}, headers=auth)


def test_recusa_servidor_remoto_e_sem_token(client, auth):
    assert client.put("/translate/settings", json={"baseUrl": "http://example.com"}, headers=auth).status_code == 400
    assert client.post("/translate", json={"text": "Olá"}).status_code == 401
