/**
 * French puts a space before "! ? : ;" and inside « ». With an ordinary one, the
 * sign can end up alone at the start of the next line ("Ziggy Zouip" / "!"), so
 * it becomes a no-break space when a text is shown. Authors keep writing
 * ordinary spaces, and the voice bank does not see the difference (`voice-key.ts`).
 */
export const frenchSpaces = (text: string): string => text.replace(/ (?=[!?;»]|:(?!:))/g, '\u00a0').replace(/« /g, '«\u00a0');

function walk(node: unknown): unknown {
  if (typeof node === 'string') return frenchSpaces(node);
  if (Array.isArray(node)) return node.map(walk);
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v)]));
  return node;
}

const done = new WeakMap<object, unknown>();
/** The same for a whole tree of messages (worked out once for each tree). */
export function frenchMessages<T extends object>(messages: T): T {
  let tidy = done.get(messages);
  if (!tidy) done.set(messages, (tidy = walk(messages)));
  return tidy as T;
}
