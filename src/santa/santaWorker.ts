// Generates the Santa mesh off the main thread (a few seconds of signed-distance sampling), so the page stays live.
import { generateSanta } from './sdfSanta.ts';
import type { PoseName, SantaMeshData } from './sdfSanta.ts';

/** message the page sends to this worker */
export interface SantaWorkerRequest { step: number; pose?: PoseName }
// this module runs as a dedicated worker: `self` is its global scope (the DOM lib types it as Window)
declare const self: {
  onmessage: ((e: MessageEvent<SantaWorkerRequest>) => void) | null;
  postMessage(message: SantaMeshData, transfer: Transferable[]): void;
};
self.onmessage = (e) => {
  const d = generateSanta(e.data.step, e.data.pose || 'stand');
  self.postMessage(d, Object.values(d).filter((v) => ArrayBuffer.isView(v)).map((v) => v.buffer as ArrayBuffer));
};
