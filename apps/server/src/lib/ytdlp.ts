import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAX_SECONDS = 15 * 60;
const TIMEOUT_MS = 120_000;

export interface FetchedAudio {
  bytes: ArrayBuffer;
  contentType: string;
}

/**
 * Downloads the best audio stream for a URL with yt-dlp and transcodes it to
 * MP3 (requires yt-dlp and ffmpeg on the server's PATH, or YTDLP_PATH).
 * The result is handed to the normal R2 upload pipeline so every device decodes
 * the same file and stays sample-synchronised.
 */
export async function downloadAudio(url: string): Promise<FetchedAudio> {
  const parsed = new URL(url);
  if (!/^(www\.|music\.|m\.)?(youtube\.com|youtu\.be)$/.test(parsed.hostname)) {
    throw new Error("Only YouTube URLs can be downloaded");
  }

  const dir = await mkdtemp(join(tmpdir(), "beatsync-ytdlp-"));
  try {
    const proc = Bun.spawn(
      [
        process.env.YTDLP_PATH ?? "yt-dlp",
        "--no-playlist",
        "--no-warnings",
        "--match-filter",
        `duration<=${MAX_SECONDS}`,
        "-f",
        "bestaudio/best",
        "-x",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "0",
        "-o",
        join(dir, "audio.%(ext)s"),
        url,
      ],
      { stdout: "ignore", stderr: "pipe" }
    );

    const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);
    const exitCode = await proc.exited;
    clearTimeout(timer);

    if (exitCode !== 0) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(`yt-dlp exited with ${exitCode}: ${stderr.slice(-300)}`);
    }

    const file = (await readdir(dir)).find((f) => f.startsWith("audio."));
    if (!file) throw new Error("yt-dlp produced no audio file (track may exceed the length limit)");

    const buf = await readFile(join(dir, file));
    const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return { bytes, contentType: "audio/mpeg" };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
