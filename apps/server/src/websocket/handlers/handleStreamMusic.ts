import { IS_DEMO_MODE } from "@/demo";
import { generateAudioFileName, uploadBytes } from "@/lib/r2";
import { downloadAudio } from "@/lib/ytdlp";
import { LAVALINK_MANAGER } from "@/managers/LavalinkManager";
import { globalManager } from "@/managers";
import { MUSIC_PROVIDER_MANAGER } from "@/managers/MusicProviderManager";
import { sendBroadcast } from "@/utils/responses";
import type { HandlerFunction } from "@/websocket/types";
import type { ExtractWSRequestFrom } from "@beatsync/shared";

export const handleStreamMusic: HandlerFunction<ExtractWSRequestFrom["STREAM_MUSIC"]> = async ({
  ws,
  message,
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const roomId = ws.data.roomId;

  // Require room to exist before processing stream request
  const room = globalManager.getRoom(roomId);
  if (!room) {
    console.error(`Stream request failed: Room ${roomId} not found`);
    return;
  }

  // Check if this track is already being streamed
  const trackId = message.trackId.toString();
  if (room.hasActiveStreamJob(trackId)) {
    console.log(`Track ${trackId} is already being streamed for room ${roomId}, ignoring duplicate request`);
    return;
  }

  // Add job to room and broadcast updated count
  room.addStreamJob(trackId);
  sendBroadcast({
    server,
    roomId,
    message: {
      type: "STREAM_JOB_UPDATE",
      activeJobCount: room.getActiveStreamJobCount(),
    },
  });

  try {
    const source = message.source ?? "legacy";

    // Use provided track name or fallback to track ID
    const originalName = message.trackName ?? `track-${message.trackId}`;

    let audioBytes: ArrayBuffer;
    let contentType: string;

    if (source === "legacy") {
      // Original provider: ask it for a direct stream URL, then download it
      if (typeof message.trackId !== "number") {
        throw new Error("Legacy tracks require a numeric id");
      }
      const streamResponse = await MUSIC_PROVIDER_MANAGER.stream(message.trackId);

      if (!streamResponse.success) {
        throw new Error("Failed to get stream URL");
      }

      const streamUrl = streamResponse.data.url;
      console.log(`Downloading audio from: ${streamUrl}`);
      const response = await fetch(streamUrl);

      if (!response.ok) {
        throw new Error(`Failed to download audio: ${response.status}`);
      }

      audioBytes = await response.arrayBuffer();
      contentType = response.headers.get("content-type") ?? "audio/mpeg";
    } else {
      // Lavalink sources: resolve to a downloadable YouTube URL (mirroring Spotify -> YouTube), then fetch audio
      if (!LAVALINK_MANAGER.isConfigured()) {
        throw new Error("Lavalink is not configured on this server");
      }
      const playableUrl = await LAVALINK_MANAGER.resolvePlayableUrl({
        id: String(message.trackId),
        source,
        artist: message.artist,
        title: message.title,
        durationSec: message.durationSec,
        isrc: message.isrc,
      });
      console.log(`Fetching audio for ${source} track via ${playableUrl}`);
      const fetched = await downloadAudio(playableUrl);
      audioBytes = fetched.bytes;
      contentType = fetched.contentType;
    }

    // Generate a unique filename for R2
    const fileName = generateAudioFileName(`${originalName}.mp3`);

    // Upload directly to R2
    console.log(`Uploading to R2: room-${roomId}/${fileName}`);
    const r2Url = await uploadBytes(audioBytes, roomId, fileName, contentType);

    // Add the audio source to the room and get updated sources list
    const sources = room.addAudioSource({ url: r2Url });

    console.log(`Successfully uploaded track to R2: ${r2Url}`);
    console.log(`Broadcasting new audio sources to room ${roomId}: ${sources.length} total sources`);

    // Broadcast to all room members that new audio is available
    sendBroadcast({
      server,
      roomId,
      message: {
        type: "ROOM_EVENT",
        event: {
          type: "SET_AUDIO_SOURCES",
          sources,
        },
      },
    });
  } catch (error) {
    console.error("Error in handleStreamMusic:", error);
  } finally {
    // Job completed or failed - remove from tracking and notify clients
    room.removeStreamJob(trackId);
    sendBroadcast({
      server,
      roomId,
      message: {
        type: "STREAM_JOB_UPDATE",
        activeJobCount: room.getActiveStreamJobCount(),
      },
    });
  }
};
