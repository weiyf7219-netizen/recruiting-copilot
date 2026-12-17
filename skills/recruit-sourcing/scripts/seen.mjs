import {
  appError,
  cardIdentity,
  parseSimpleCsv,
  readTextIfExists,
  resolveWorkspace,
  serializeSimpleCsv,
  writeTextAtomic
} from './lib.mjs';

export const SEEN_PATH = 'runtime/sourcing/search-seen.csv';
export const SEEN_HEADER = ['seen_at', 'role_id', 'platform', 'card_key', 'candidate_id', 'name', 'source_detail'];

function validSeenHeader(header) {
  return Array.isArray(header) && header.length === SEEN_HEADER.length && header.every((cell, index) => cell === SEEN_HEADER[index]);
}

export async function loadSeenRows(root, { days = 90, now = Date.now() } = {}) {
  const text = await readTextIfExists(root, SEEN_PATH);
  if (text === null) return { rows: [], active: new Map(), total: 0 };
  const parsed = parseSimpleCsv(text);
  if (!parsed.length) return { rows: [], active: new Map(), total: 0 };
  if (!validSeenHeader(parsed[0])) throw appError('SEEN_FILE_INVALID', `${SEEN_PATH} 表头不符合约定`);
  const rows = parsed.slice(1).filter(row => row.length === SEEN_HEADER.length);
  const cutoff = Number(now) - days * 24 * 60 * 60 * 1000;
  const active = new Map();
  for (const row of rows) {
    const timestamp = Date.parse(row[0]);
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    active.set(row[3], row);
  }
  return { rows, active, total: rows.length };
}

export async function markSeen({ workspace, roleId, cards, sourceDetail = '', now } = {}) {
  const root = await resolveWorkspace(workspace);
  if (!Array.isArray(cards)) throw appError('INPUT_INVALID', '输入必须是卡片数组，或包含 cards 数组的对象');
  if (!cards.length) return { ok: true, added: 0, duplicates: 0, total: 0, path: SEEN_PATH };
  const timestampDate = now ? new Date(now) : new Date();
  if (!Number.isFinite(timestampDate.getTime())) throw appError('ARGS_INVALID', '--now 必须是有效时间');
  const existing = await loadSeenRows(root, { days: 36500, now: timestampDate.getTime() });
  const byKey = new Map(existing.rows.map(row => [row[3], row]));
  let added = 0;
  let duplicates = 0;
  for (const card of cards) {
    const identity = cardIdentity(card);
    if (byKey.has(identity.seen_key)) {
      duplicates++;
      continue;
    }
    const row = [
      timestampDate.toISOString(),
      String(roleId ?? card.role_id ?? card.roleId ?? ''),
      identity.platform,
      identity.seen_key,
      identity.id,
      String(card.name ?? card.candidate_name ?? '').trim(),
      String(card.source_detail ?? card.sourceDetail ?? sourceDetail ?? '').trim()
    ];
    byKey.set(identity.seen_key, row);
    added++;
  }
  const rows = [...byKey.values()];
  await writeTextAtomic(root, SEEN_PATH, serializeSimpleCsv(SEEN_HEADER, rows));
  return { ok: true, added, duplicates, total: rows.length, path: SEEN_PATH };
}
