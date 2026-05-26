#!/usr/bin/env python3
"""Measure StepFun step-audio-2 Realtime API latency.

The script intentionally reads the API key from an environment variable only.
Do not paste credentials into this file or into command arguments.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Any


DEFAULT_API_URL = "wss://api.stepfun.com/v1/realtime"
DEFAULT_PROMPT = "请用一句话回答：现在适合测试语音 API 的回复速度吗？"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Measure StepFun step-audio-2 Realtime API response latency."
    )
    parser.add_argument("--model", default="step-audio-2", help="Realtime model id.")
    parser.add_argument(
        "--api-url",
        default=DEFAULT_API_URL,
        help="Realtime WebSocket endpoint without the model query string.",
    )
    parser.add_argument(
        "--mode",
        choices=("text", "audio"),
        default="text",
        help="text measures first text delta; audio also measures first audio delta.",
    )
    parser.add_argument("--prompt", default=DEFAULT_PROMPT, help="User prompt to send.")
    parser.add_argument(
        "--voice",
        default="qingchunshaonv",
        help="Voice id for audio mode, for example qingchunshaonv.",
    )
    parser.add_argument(
        "--instructions",
        default="你是一个回复简洁、自然的中文语音助手。",
        help="Session instructions.",
    )
    parser.add_argument("--runs", type=int, default=1, help="Number of independent runs.")
    parser.add_argument(
        "--timeout",
        type=float,
        default=45.0,
        help="Seconds to wait for a single run before failing.",
    )
    parser.add_argument(
        "--api-key-env",
        default="STEPFUN_API_KEY",
        help="Environment variable that contains the StepFun API key.",
    )
    parser.add_argument(
        "--save-audio",
        type=Path,
        help="Optional path for raw PCM16 audio bytes. Only used with --mode audio.",
    )
    parser.add_argument(
        "--verbose-events",
        action="store_true",
        help="Print every server event type to stderr.",
    )
    return parser.parse_args()


def load_websocket_module() -> Any:
    try:
        import websocket  # type: ignore[import-not-found]
    except ImportError:
        print(
            "Missing dependency: install it with `python3 -m pip install websocket-client`.",
            file=sys.stderr,
        )
        raise SystemExit(1)
    return websocket


def monotonic_ms(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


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

        try:
            event = json.loads(message)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"received non-JSON message: {message!r}") from exc

        if event.get("type") == "error":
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
        "input_audio_format": "pcm16",
        "output_audio_format": "pcm16",
    }
    if args.mode == "audio":
        session["voice"] = args.voice
    return {"type": "session.update", "session": session}


def build_response_create(args: argparse.Namespace) -> dict[str, Any]:
    response: dict[str, Any] = {
        "modalities": ["text"] if args.mode == "text" else ["text", "audio"],
    }
    if args.mode == "audio":
        response["voice"] = args.voice
        response["output_audio_format"] = "pcm16"
    return {"type": "response.create", "response": response}


def build_text_item(prompt: str) -> dict[str, Any]:
    return {
        "type": "conversation.item.create",
        "item": {
            "type": "message",
            "role": "user",
            "content": [{"type": "input_text", "text": prompt}],
        },
    }


def run_once(
    websocket: Any,
    args: argparse.Namespace,
    api_key: str,
    run_index: int,
) -> dict[str, Any]:
    started_at = time.perf_counter()
    deadline = time.monotonic() + args.timeout
    url = f"{args.api_url}?model={args.model}"
    ws = websocket.create_connection(
        url,
        header=[f"Authorization: Bearer {api_key}"],
        timeout=args.timeout,
    )

    audio_chunks: list[bytes] = []
    text_chunks: list[str] = []
    metrics: dict[str, Any] = {
        "run": run_index,
        "model": args.model,
        "mode": args.mode,
        "websocket_connect_ms": monotonic_ms(started_at),
        "session_created_ms": None,
        "session_updated_ms": None,
        "response_created_ms": None,
        "first_text_delta_ms": None,
        "first_audio_delta_ms": None,
        "first_audio_transcript_delta_ms": None,
        "response_done_ms": None,
        "audio_bytes": 0,
        "text": "",
    }

    try:
        wait_for_event_type(websocket, ws, "session.created", deadline, args.verbose_events)
        metrics["session_created_ms"] = monotonic_ms(started_at)

        send_event(ws, build_session_update(args))
        wait_for_event_type(websocket, ws, "session.updated", deadline, args.verbose_events)
        metrics["session_updated_ms"] = monotonic_ms(started_at)

        send_event(ws, build_text_item(args.prompt))

        request_started_at = time.perf_counter()
        send_event(ws, build_response_create(args))

        while True:
            event = recv_event(websocket, ws, deadline)
            event_type = event.get("type", "")
            if args.verbose_events:
                print(f"< {event_type}", file=sys.stderr)

            if event_type == "response.created" and metrics["response_created_ms"] is None:
                metrics["response_created_ms"] = monotonic_ms(request_started_at)
            elif event_type == "response.text.delta":
                if metrics["first_text_delta_ms"] is None:
                    metrics["first_text_delta_ms"] = monotonic_ms(request_started_at)
                text_chunks.append(event.get("delta", ""))
            elif event_type == "response.audio_transcript.delta":
                if metrics["first_audio_transcript_delta_ms"] is None:
                    metrics["first_audio_transcript_delta_ms"] = monotonic_ms(request_started_at)
            elif event_type == "response.audio.delta":
                if metrics["first_audio_delta_ms"] is None:
                    metrics["first_audio_delta_ms"] = monotonic_ms(request_started_at)
                delta = event.get("delta", "")
                if delta:
                    audio_chunks.append(base64.b64decode(delta))
            elif event_type == "response.done":
                metrics["response_done_ms"] = monotonic_ms(request_started_at)
                break

        metrics["audio_bytes"] = sum(len(chunk) for chunk in audio_chunks)
        metrics["text"] = "".join(text_chunks).strip()

        if args.save_audio and audio_chunks:
            output_path = args.save_audio
            if args.runs > 1:
                output_path = output_path.with_name(
                    f"{output_path.stem}-run-{run_index}{output_path.suffix}"
                )
            output_path.parent.mkdir(parents=True, exist_ok=True)
            output_path.write_bytes(b"".join(audio_chunks))
            metrics["audio_path"] = str(output_path)

        return metrics
    finally:
        ws.close()


def summarize(results: list[dict[str, Any]]) -> dict[str, Any]:
    numeric_keys = [
        "websocket_connect_ms",
        "session_created_ms",
        "session_updated_ms",
        "response_created_ms",
        "first_text_delta_ms",
        "first_audio_delta_ms",
        "first_audio_transcript_delta_ms",
        "response_done_ms",
        "audio_bytes",
    ]
    summary: dict[str, Any] = {"runs": len(results)}
    for key in numeric_keys:
        values = [result[key] for result in results if isinstance(result.get(key), int)]
        if values:
            summary[key] = {
                "min": min(values),
                "mean": round(statistics.fmean(values), 1),
                "median": round(statistics.median(values), 1),
                "max": max(values),
            }
    return summary


def main() -> int:
    args = parse_args()
    api_key = os.environ.get(args.api_key_env)
    if not api_key:
        print(f"Set {args.api_key_env} before running this script.", file=sys.stderr)
        return 1

    websocket = load_websocket_module()

    if args.runs < 1:
        print("--runs must be at least 1", file=sys.stderr)
        return 2

    results: list[dict[str, Any]] = []
    for run_index in range(1, args.runs + 1):
        try:
            result = run_once(websocket, args, api_key, run_index)
        except Exception as exc:
            print(f"Run {run_index} failed: {exc}", file=sys.stderr)
            return 1
        results.append(result)
        print(json.dumps(result, ensure_ascii=False))

    if len(results) > 1:
        print(json.dumps({"summary": summarize(results)}, ensure_ascii=False))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
