import { RoomGate } from "@/components/RoomGate";

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoomGate roomId={id} />;
}
