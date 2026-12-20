import type { RoomState } from "@/lib/types";

export function PeoplePanel({ state, clientId }: { state: RoomState; clientId: string }) {
  const people = Object.entries(state.members);
  return (
    <div className="panel">
      <ul className="list">
        {people.map(([id, m]) => (
          <li key={id} className="row">
            <div className="avatar">{m.name.slice(0, 1).toUpperCase()}</div>
            <div className="grow">
              <div className="row-title">
                {m.name}
                {id === clientId ? " (you)" : ""}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
