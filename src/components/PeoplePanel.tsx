"use client";

import type { Send } from "@/lib/useRoom";
import type { RoomState } from "@/lib/types";
import { countryFlag, Icon } from "./Icons";

interface Props {
  state: RoomState;
  clientId: string;
  send: Send;
}

/** Connected listeners: flag avatar, admin crown, and (for admins) a crown toggle. */
export function PeoplePanel({ state, clientId, send }: Props) {
  const people = Object.entries(state.members).sort(([a], [b]) => {
    if (a === clientId) return -1;
    if (b === clientId) return 1;
    return 0;
  });
  const iAmAdmin = state.admins.includes(clientId);

  return (
    <ul className="list users">
      {people.map(([id, m]) => {
        const admin = state.admins.includes(id);
        const flag = countryFlag(m.country);
        return (
          <li key={id} className={`user ${id === clientId ? "me" : ""}`}>
            <div className="avatar" title={m.country ?? ""}>
              {flag ? <span className="flag">{flag}</span> : m.name.slice(0, 1).toUpperCase()}
              {admin && (
                <span className="crown-badge" title="Admin">
                  <Icon name="crown" size={11} />
                </span>
              )}
            </div>
            <div className="grow">
              <div className="row-title">{m.name}</div>
            </div>
            {id === clientId && <span className="you-pill">You</span>}
            {iAmAdmin && id !== clientId && (
              <button
                className={`icon-btn ${admin ? "lit" : ""}`}
                onClick={() => void send({ type: "admin", target: id, on: !admin })}
                aria-label={admin ? `Remove admin from ${m.name}` : `Make ${m.name} an admin`}
                title={admin ? "Remove admin" : "Make admin"}
              >
                <Icon name="crown" size={18} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
