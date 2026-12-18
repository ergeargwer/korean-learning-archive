#!/usr/bin/env python3
"""Batch Korean TTS synthesis via edge-tts (Microsoft neural voices).

Reads JSON lines on stdin: {"text": "...", "out": "path.mp3"}
Usage: edge_tts_synth.py [voice] [concurrency]
Requires: pip install edge-tts websockets
(e.g. in ~/workspace/venvs/edge-tts)

Transport note: the stock edge_tts aiohttp client fails behind some
TLS-intercepting proxies (certifi CA mismatch, mangled WS upgrade
headers -> HTTP 400/101). This helper therefore speaks the same
edge-tts protocol over the `websockets` client with trimmed headers,
the system CA bundle, and the https_proxy env var when present.
"""
import asyncio
import json
import os
import ssl
import sys

import websockets
from edge_tts.config import TTSConfig
from edge_tts.constants import SEC_MS_GEC_VERSION, WSS_HEADERS, WSS_URL
from edge_tts.drm import DRM
from edge_tts.protocol import (
    connect_id,
    date_to_string,
    get_headers_and_data,
    mkssml,
    ssml_headers_plus_data,
)

VOICE = sys.argv[1] if len(sys.argv) > 1 else "ko-KR-SunHiNeural"
CONCURRENCY = int(sys.argv[2]) if len(sys.argv) > 2 else 8
PROXY = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY") or None
_CA = os.environ.get("SSL_CERT_FILE") or "/etc/ssl/certs/ca-certificates.crt"
SSL_CTX = ssl.create_default_context(cafile=_CA) if os.path.exists(_CA) else None
# Headers that break the WS upgrade behind intercepting proxies.
_DROP = {"Sec-WebSocket-Version", "Pragma", "Cache-Control", "Accept-Encoding"}


async def synth_once(text):
    url = (f"{WSS_URL}&ConnectionId={connect_id()}"
           f"&Sec-MS-GEC={DRM.generate_sec_ms_gec()}"
           f"&Sec-MS-GEC-Version={SEC_MS_GEC_VERSION}")
    headers = {k: v for k, v in DRM.headers_with_muid(WSS_HEADERS).items()
               if k not in _DROP}
    audio = bytearray()
    async with websockets.connect(
            url, additional_headers=headers, ssl=SSL_CTX, proxy=PROXY,
            max_size=None, open_timeout=20) as ws:
        await ws.send(
            f"X-Timestamp:{date_to_string()}\r\n"
            "Content-Type:application/json; charset=utf-8\r\n"
            "Path:speech.config\r\n\r\n"
            '{"context":{"synthesis":{"audio":{"metadataoptions":{'
            '"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},'
            '"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n')
        cfg = TTSConfig(VOICE, "+0%", "+0%", "+0Hz", "SentenceBoundary")
        await ws.send(ssml_headers_plus_data(
            connect_id(), date_to_string(), mkssml(cfg, text)))
        async for msg in ws:
            if isinstance(msg, bytes):
                header_len = int.from_bytes(msg[:2], "big")
                params, data = get_headers_and_data(msg, header_len)
                if params.get(b"Path") == b"audio":
                    audio += data
            elif "Path:turn.end" in msg:
                break
    if not audio:
        raise RuntimeError("no audio received")
    return bytes(audio)


async def synth(sem, job):
    async with sem:
        last = None
        for attempt in range(3):
            try:
                data = await synth_once(job["text"])
                tmp = job["out"] + ".part"
                with open(tmp, "wb") as fh:
                    fh.write(data)
                os.replace(tmp, job["out"])
                print(json.dumps({"out": job["out"], "ok": True,
                                  "bytes": len(data)}), flush=True)
                return True
            except Exception as exc:  # retry transient network failures
                last = exc
                await asyncio.sleep(1 + attempt * 2)
        print(json.dumps({"out": job["out"], "ok": False,
                          "error": str(last)}), flush=True)
        return False


async def main():
    jobs = [json.loads(line) for line in sys.stdin if line.strip()]
    sem = asyncio.Semaphore(CONCURRENCY)
    results = await asyncio.gather(*(synth(sem, j) for j in jobs))
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    asyncio.run(main())
