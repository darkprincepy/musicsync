import { failure, json } from "@/lib/http";
import { createRoom } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const room = await createRoom();
    return json({ roomId: room.id });
  } catch (e) {
    return failure(e);
  }
}
