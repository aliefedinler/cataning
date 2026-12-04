import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { ClientSnapshot } from '../client';
import type { Action, PlayerId } from '../engine';
import { useSession } from './store';

const noop = () => () => {};

/** The current game as the viewer sees it. Re-renders whenever the client changes. */
export function useGame(): { snap: ClientSnapshot | null; viewer: PlayerId | null; name: (p: PlayerId) => string; act: (a: Action) => boolean } {
  const client = useSession((s) => s.client);
  const viewer = useSession((s) => s.viewer);
  const fail = useSession((s) => s.fail);
  const version = useSyncExternalStore(client ? (cb) => client.subscribe(cb) : noop, () => client?.version() ?? -1);
  const snap = useMemo(
    () => (client ? client.snapshot(viewer) : null),
    // version is the change signal for the client's internal state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, viewer, version],
  );
  const name = useCallback((p: PlayerId) => client?.seats[p]?.name ?? `Player ${p + 1}`, [client]);
  const act = useCallback(
    (a: Action) => {
      if (!client) return false;
      const r = client.dispatch(a);
      if (!r.ok) fail(r.error.message);
      else fail(null);
      return r.ok;
    },
    [client, fail],
  );
  return { snap, viewer, name, act };
}

/** True when the given action type is among the viewer's legal moves. */
export function can(snap: ClientSnapshot, type: Action['type']): boolean {
  return snap.legal.actions.some((a) => a.type === type);
}
