import { NextResponse } from "next/server";
import { ConfigError } from "./store";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function failure(e: unknown): NextResponse {
  const message = e instanceof Error ? e.message : "Something went wrong";
  return json({ error: message }, e instanceof ConfigError ? 503 : 502);
}

export const ROOM_ID = /^\d{6}$/;
export const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export function cleanName(v: unknown): string {
  const s =
    typeof v === "string"
      ? v
          .replace(/[\u0000-\u001f<>]/g, "")
          .trim()
          .slice(0, 24)
      : "";
  return s || "guest";
}
