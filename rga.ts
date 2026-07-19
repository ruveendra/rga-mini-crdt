// rga.ts — Minimal RGA (Replicated Growable Array) CRDT for a single text sequence.
// This is the core algorithm Automerge's list/text type is built on.

type Actor = string;

export interface ItemId {
  actor: Actor;
  seq: number;
}

function idKey(id: ItemId): string {
  return `${id.actor}:${id.seq}`;
}

// Sort order for concurrent siblings: higher Lamport seq sorts closer to the
// parent. Ties (same seq, different actor — shouldn't normally happen since
// seq is globally unique per actor, but kept for determinism) broken by actor id.
// Returns <0 if `a` should come before `b`.
function idCompare(a: ItemId, b: ItemId): number {
  if (a.seq !== b.seq) return b.seq - a.seq; // descending by seq
  return a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0;
}

interface Item {
  id: ItemId;
  parent: ItemId | 'ROOT';
  value: string | null; // null = tombstone (deleted, kept for structural integrity)
}

export interface InsertOp {
  type: 'insert';
  id: ItemId;
  parent: ItemId | 'ROOT';
  value: string;
}

export interface DeleteOp {
  type: 'delete';
  id: ItemId;
}

export type Op = InsertOp | DeleteOp;

export class RGADocument {
  private actor: Actor;
  private items = new Map<string, Item>();          // idKey -> Item
  private children = new Map<string, ItemId[]>();   // parentKey -> sorted children
  private lamport = 0;                               // highest seq ever seen or assigned

  constructor(actor: Actor) {
    this.actor = actor;
  }

  private nextId(): ItemId {
    this.lamport += 1;
    return { actor: this.actor, seq: this.lamport };
  }

  private parentKey(p: ItemId | 'ROOT'): string {
    return p === 'ROOT' ? 'ROOT' : idKey(p);
  }

  private insertChildSorted(parent: ItemId | 'ROOT', id: ItemId) {
    const key = this.parentKey(parent);
    const list = this.children.get(key) ?? [];
    let i = 0;
    while (i < list.length && idCompare(list[i], id) < 0) i++;
    list.splice(i, 0, id);
    this.children.set(key, list);
  }

  /** LOCAL EDIT: insert `value` immediately after `afterId` ('ROOT' = start of doc). */
  insertAfter(afterId: ItemId | 'ROOT', value: string): InsertOp {
    const id = this.nextId();
    const op: InsertOp = { type: 'insert', id, parent: afterId, value };
    this.applyOp(op);
    return op;
  }

  /** LOCAL EDIT: tombstone an item (don't physically remove it). */
  delete(id: ItemId): DeleteOp {
    const op: DeleteOp = { type: 'delete', id };
    this.applyOp(op);
    return op;
  }

  /**
   * Apply any op, local or remote. Idempotent — applying the same insert
   * twice is a no-op after the first time, so re-delivery is safe.
   */
  applyOp(op: Op) {
    if (op.type === 'insert') {
      const key = idKey(op.id);
      if (this.items.has(key)) return;
      this.items.set(key, { id: op.id, parent: op.parent, value: op.value });
      this.insertChildSorted(op.parent, op.id);
      this.lamport = Math.max(this.lamport, op.id.seq);
    } else {
      const item = this.items.get(idKey(op.id));
      if (item) item.value = null;
    }
  }

  /** Depth-first flatten, skipping tombstones, to get the visible text. */
  toText(): string {
    let out = '';
    const walk = (parent: ItemId | 'ROOT') => {
      const kids = this.children.get(this.parentKey(parent)) ?? [];
      for (const id of kids) {
        const item = this.items.get(idKey(id))!;
        if (item.value !== null) out += item.value;
        walk(id);
      }
    };
    walk('ROOT');
    return out;
  }

  /**
   * Visible items in document order with their ids. A real editor uses this
   * to map a cursor position -> ItemId, so it knows what to pass into
   * insertAfter()/delete() for the next local edit.
   */
  toItems(): { id: ItemId; value: string }[] {
    const out: { id: ItemId; value: string }[] = [];
    const walk = (parent: ItemId | 'ROOT') => {
      const kids = this.children.get(this.parentKey(parent)) ?? [];
      for (const id of kids) {
        const item = this.items.get(idKey(id))!;
        if (item.value !== null) out.push({ id, value: item.value });
        walk(id);
      }
    };
    walk('ROOT');
    return out;
  }
}
