# Auto Phone Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an automated phone demo path where AI speaks first, then the app enters continuous listening after the opening line.

**Architecture:** Keep phone UI automation and voice conversation separate. The browser app gains URL-driven auto demo options and an environment-key proxy path for local demos; a Node orchestrator starts the Vite server and opens the local URL without writing API keys to disk. Open-AutoGLM remains an external dependency invoked from a temporary checkout or configured path.

**Tech Stack:** React, TypeScript, Vite WebSocket proxy, Vitest, Node.js ESM, ADB/Open-AutoGLM.

---

## Files

- Modify: `src/lib/session.ts` and `src/lib/session.test.ts` for response-level opening instructions.
- Create: `src/lib/auto-demo.ts` and `src/lib/auto-demo.test.ts` for safe URL option parsing without API keys.
- Modify: `src/App.tsx` to support auto connect, AI opening line, and auto listening.
- Modify: `vite.config.ts` to optionally use `STEPFUN_API_KEY` from the process environment when the client sends a demo sentinel auth event.
- Create: `scripts/auto-phone-demo.mjs` and `scripts/auto-phone-demo.test.mjs` for local orchestration command construction and required env validation.
- Modify: `package.json` to add `phone:auto-demo`.
- Modify: `docs/phone-demo.md` and `docs/phone-ai-architecture.md` to document the full automatic flow and limitations.

## Tasks

1. Add tested response-level opening event helpers.
2. Add tested URL parser for auto phone demo options.
3. Add env-key support to local proxy without logging secrets.
4. Wire the frontend auto connect, opening line, and auto-listen behavior.
5. Add orchestration script and tests.
6. Update docs and run full verification.
