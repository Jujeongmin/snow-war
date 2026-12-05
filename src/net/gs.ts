// One shared connection to the Verse8 game server. The verse id comes from VITE_AGENT8_VERSE, which the Verse8
// project sets; without it (local builds) everything stays offline. The SDK is loaded only when needed: its class
// touches localStorage as soon as it is evaluated.
import type { GameServer } from '@agent8/gameserver/dist/src/server/GameServer.js';

export const VERSE = import.meta.env.VITE_AGENT8_VERSE as string | undefined;
let connecting: Promise<GameServer | null> | null = null;

export function server(): Promise<GameServer | null> {
  if (!VERSE) return Promise.resolve(null);
  if (!connecting) {
    connecting = (async () => {
      try {
        const { GameServer } = await import('@agent8/gameserver/dist/src/server/GameServer.js');
        const gs = new GameServer();
        const ok = await Promise.race([gs.connect(), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);
        return ok ? gs : null;
      } catch { return null; }
    })().then((gs) => { if (!gs) connecting = null; return gs; }); // try again next time after a failure
  }
  return connecting;
}
export type { GameServer };
