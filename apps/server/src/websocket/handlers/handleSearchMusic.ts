import { IS_DEMO_MODE } from "@/demo";
import { LAVALINK_MANAGER } from "@/managers/LavalinkManager";
import { MUSIC_PROVIDER_MANAGER } from "@/managers/MusicProviderManager";
import { sendUnicast } from "@/utils/responses";
import type { HandlerFunction } from "@/websocket/types";
import type { ExtractWSRequestFrom } from "@beatsync/shared";

export const handleSearchMusic: HandlerFunction<ExtractWSRequestFrom["SEARCH_MUSIC"]> = async ({ ws, message }) => {
  if (IS_DEMO_MODE) return;
  try {
    // Default to YouTube via Lavalink when it is configured, else the legacy catalogue
    const source = message.source ?? (LAVALINK_MANAGER.isConfigured() ? "youtube" : "legacy");
    const offset = message.offset ?? 0;

    if (source !== "legacy" && !LAVALINK_MANAGER.isConfigured()) {
      throw new Error("Lavalink is not configured on this server");
    }

    const data =
      source === "legacy"
        ? await MUSIC_PROVIDER_MANAGER.search(message.query, offset)
        : await LAVALINK_MANAGER.search(message.query, source, offset);

    sendUnicast({
      ws,
      message: {
        type: "SEARCH_RESPONSE",
        response: {
          type: "success",
          response: data,
        },
      },
    });
  } catch (error) {
    console.error(error);
    sendUnicast({
      ws,
      message: {
        type: "SEARCH_RESPONSE",
        response: {
          type: "error",
          message: "An error occurred while searching",
        },
      },
    });
  }
};
