// Sculpts the town tree's body off the main thread (treeBody.ts) and hands the arrays back.
import { sculptTree } from './treeBody.ts';

const b = sculptTree();
(self as unknown as Worker).postMessage(b, [b.pos.buffer, b.nor.buffer, b.col.buffer, b.idx.buffer]);
