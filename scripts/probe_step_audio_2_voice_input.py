#!/usr/bin/env python3
"""Probe StepFun realtime voice-input turns without using the browser.

The API key is intentionally read from an environment variable only.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path
from typing import Any


DEFAULT_API_URL = "wss://api.stepfun.com/v1/realtime"
DEFAULT_TEXT = "你好，请用一句话介绍你自己。"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Send a PCM16 voice turn to StepFun realtime and measure response events.",
    )
    parser.add_argument("--api-url", default=DEFAULT_API_URL)
    parser.add_argument(
        "--proxy-url",
        help="Optional local proxy WebSocket URL, for example ws://127.0.0.1:5174/api/realtime?model=step-audio-2&endpoint=cn.",
    )
    parser.add_argument("--model", default="step-audio-2")
    parser.add_argument("--api-key-env", default="STEPFUN_API_KEY")
    parser.add_argument("--voice", default="qingchunshaonv")
    parser.add_argument(
        "--instructions",
        default="你是一个自然、简洁、有亲和力的中文语音助手。回答时像真人对话，不要太长。",
    )
    parser.add_argument("--input-wav", type=Path)
    parser.add_argument("--synthesize-text", default=DEFAULT_TEXT)
    parser.add_argument("--chunk-ms", type=int, default=20)
    parser.add_argument("--trailing-silence-ms", type=int, default=300)
    parser.add_argument("--timeout", type=float, default=45)
    parser.add_argument(
        "--turn-detection",
        choices=("omit", "null", "server-vad"),
        default="omit",
        help="Session turn_detection shape to test.",
    )
    parser.add_argument("--verbose-events", action="store_true")
    parser.add_argument("--save-output-audio", type=Path)
    return parser.parse_args()


def load_websocket_module() -> Any:
    try:
        import websocket  # type: ignore[import-not-found]
    except ImportError:
        print("Missing dependency: websocket-client", file=sys.stderr)
        raise SystemExit(1)
    return websocket


def monotonic_ms(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


def synthesize_wav(text: str) -> Path:
    temp_dir = Path(tempfile.mkdtemp(prefix="stepfun-voice-probe-"))
    aiff_path = temp_dir / "input.aiff"
    wav_path = temp_dir / "input.wav"
    subprocess.run(["say", "-v", "Tingting", "-o", str(aiff_path), text], check=True)
    subprocess.run(
        ["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1", str(aiff_path), str(wav_path)],
        check=True,
    )
    return wav_path


def read_pcm16_wav(path: Path, trailing_silence_ms: int) -> bytes:
    with wave.open(str(path), "rb") as wav:
        channels = wav.getnchannels()
        sample_width = wav.getsampwidth()
        frame_rate = wav.getframerate()
        if channels != 1 or sample_width != 2 or frame_rate != 24000:
            raise ValueError(
                f"Expected mono 24kHz PCM16 WAV, got channels={channels}, "
                f"sample_width={sample_width}, frame_rate={frame_rate}",
            )
        pcm = wav.readframes(wav.getnframes())

    silence_bytes = max(0, round(24000 * trailing_silence_ms / 1000)) * 2
    return pcm + (b"\x00" * silence_bytes)


def send_event(ws: Any, event: dict[str, Any]) -> None:
    ws.send(json.dumps(event, ensure_ascii=False))


def recv_event(websocket: Any, ws: Any, deadline: float) -> dict[str, Any]:
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("timed out waiting for Realtime API event")
        ws.settimeout(min(1.0, remaining))
        try:
            message = ws.recv()
        except websocket.WebSocketTimeoutException:
            continue

        if isinstance(message, bytes):
            message = message.decode("utf-8")
        event = json.loads(message)
        if event.get("type") in {"error", "proxy.error"}:
            raise RuntimeError(json.dumps(event, ensure_ascii=False))
        return event


def wait_for_event_type(
    websocket: Any,
    ws: Any,
    wanted_type: str,
    deadline: float,
    verbose_events: bool,
) -> dict[str, Any]:
    while True:
        event = recv_event(websocket, ws, deadline)
        event_type = event.get("type", "")
        if verbose_events:
            print(f"< {event_type}", file=sys.stderr)
        if event_type == wanted_type:
            return event


def build_session_update(args: argparse.Namespace) -> dict[str, Any]:
    session: dict[str, Any] = {
        "modalities": ["text", "audio"],
        "instructions": args.instructions,
        "voice": args.voice,
        "input_audio_format": "pcm16",
        "output_audio_format": "pcm16",
    }
    if args.turn_detection == "null":
        session["turn_detection"] = None
    elif args.turn_detection == "server-vad":
        session["turn_detection"] = {
            "type": "server_vad",
            "prefix_padding_ms": 500,
            "silence_duration_ms": 300,
        }
    return {"type": "session.update", "session": session}


def run_probe(args: argparse.Namespace, api_key: str) -> dict[str, Any]:
    websocket = load_websocket_module()
    started_at = time.perf_counter()
    request_started_at: float | None = None
    deadline = time.monotonic() + args.timeout
    wav_path = args.input_wav or synthesize_wav(args.synthesize_text)
    pcm = read_pcm16_wav(wav_path, args.trailing_silence_ms)
    chunk_bytes = max(2, round(24000 * args.chunk_ms / 1000) * 2)
    if args.proxy_url:
        url = args.proxy_url
        ws = websocket.create_connection(url, timeout=args.timeout)
        send_event(ws, {"type": "proxy.auth", "apiKey": api_key})
    else:
        url = f"{args.api_url}?model={args.model}"
        ws = websocket.create_connection(
            url,
            header=[f"Authorization: Bearer {api_key}"],
            timeout=args.timeout,
        )

    metrics: dict[str, Any] = {
        "model": args.model,
        "turn_detection": args.turn_detection,
        "input_wav": str(wav_path),
        "input_audio_bytes": len(pcm),
        "input_chunks": 0,
        "websocket_connect_ms": monotonic_ms(started_at),
        "session_created_ms": None,
        "session_updated_ms": None,
        "committed_ms": None,
        "input_transcript_ms": None,
        "response_created_ms": None,
        "first_audio_delta_ms": None,
        "first_audio_transcript_delta_ms": None,
        "response_done_ms": None,
        "input_transcript": "",
        "assistant_transcript": "",
        "output_audio_bytes": 0,
    }
    output_audio: list[bytes] = []
    assistant_text: list[str] = []

    try:
        wait_for_event_type(websocket, ws, "session.created", deadline, args.verbose_events)
        metrics["session_created_ms"] = monotonic_ms(started_at)
        send_event(ws, build_session_update(args))
        wait_for_event_type(websocket, ws, "session.updated", deadline, args.verbose_events)
        metrics["session_updated_ms"] = monotonic_ms(started_at)

        send_event(ws, {"type": "input_audio_buffer.clear"})
        for index in range(0, len(pcm), chunk_bytes):
            chunk = pcm[index : index + chunk_bytes]
            send_event(
                ws,
                {
                    "type": "input_audio_buffer.append",
                    "audio": base64.b64encode(chunk).decode("ascii"),
                },
            )
            metrics["input_chunks"] += 1

        request_started_at = time.perf_counter()
        send_event(ws, {"type": "input_audio_buffer.commit"})
        send_event(ws, {"type": "response.create"})

        while True:
            event = recv_event(websocket, ws, deadline)
            event_type = event.get("type", "")
            if args.verbose_events:
                print(f"< {event_type}", file=sys.stderr)

            if event_type == "input_audio_buffer.committed":
                metrics["committed_ms"] = monotonic_ms(request_started_at)
            elif event_type == "conversation.item.input_audio_transcription.completed":
                metrics["input_transcript_ms"] = monotonic_ms(request_started_at)
                metrics["input_transcript"] = event.get("transcript", "")
            elif event_type == "response.created":
                metrics["response_created_ms"] = monotonic_ms(request_started_at)
            elif event_type == "response.audio_transcript.delta":
                if metrics["first_audio_transcript_delta_ms"] is None:
                    metrics["first_audio_transcript_delta_ms"] = monotonic_ms(request_started_at)
                assistant_text.append(event.get("delta", ""))
            elif event_type == "response.audio.delta":
                if metrics["first_audio_delta_ms"] is None:
                    metrics["first_audio_delta_ms"] = monotonic_ms(request_started_at)
                delta = event.get("delta", "")
                if delta:
                    output_audio.append(base64.b64decode(delta))
            elif event_type == "response.done":
                metrics["response_done_ms"] = monotonic_ms(request_started_at)
                break

        metrics["assistant_transcript"] = "".join(assistant_text)
        metrics["output_audio_bytes"] = sum(len(chunk) for chunk in output_audio)
        if args.save_output_audio and output_audio:
            args.save_output_audio.parent.mkdir(parents=True, exist_ok=True)
            args.save_output_audio.write_bytes(b"".join(output_audio))
            metrics["output_audio_path"] = str(args.save_output_audio)
        return metrics
    finally:
        ws.close()


def main() -> int:
    args = parse_args()
    api_key = os.environ.get(args.api_key_env)
    if not api_key:
        print(f"Set {args.api_key_env} before running this script.", file=sys.stderr)
        return 1
    try:
        print(json.dumps(run_probe(args, api_key), ensure_ascii=False))
    except Exception as exc:
        print(f"Probe failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
