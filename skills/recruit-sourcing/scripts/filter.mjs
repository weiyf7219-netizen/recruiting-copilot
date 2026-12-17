import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  appError,
  cardIdentity,
  failJson,
  outputJson,
  parseArgs,
  readStdin,
  resolveWorkspace
} from './lib.mjs';
import { loadSeenRows } from './seen.mjs';

function parsePayload(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw appError('INPUT_INVALID', 'stdin 必须是 JSON');
  }
  const cards = Array.isArray(value) ? value : value?.cards;
  if (!Array.isArray(cards)) throw appError('INPUT_INVALID', '输入必须是卡片数组，或包含 cards 数组的对象');
  return cards;
}

export async function filterCards({ workspace, text, days = 90, now } = {}) {
  const root = await resolveWorkspace(workspace);
  const cards = parsePayload(text);
  const nowMs = now ? Date.parse(now) : Date.now();
  if (!Number.isFinite(nowMs)) throw appError('ARGS_INVALID', '--now 必须是有效时间');
  const { active } = await loadSeenRows(root, { days, now: nowMs });
  const fresh = [];
  const filtered = [];
  for (const card of cards) {
    const identity = cardIdentity(card);
    if (active.has(identity.seen_key)) {
      filtered.push({ seen_key: identity.seen_key, name: card.name ?? '', platform: identity.platform });
      continue;
    }
    fresh.push({ ...card, seen_key: identity.seen_key, id_quality: identity.id_quality });
  }
  return {
    ok: true,
    input_count: cards.length,
    new_count: fresh.length,
    filtered_count: filtered.length,
    cards: fresh,
    filtered
  };
}

export async function filterCLI(argv) {
  const args = parseArgs(argv);
  if (!args.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  const days = args.days === undefined ? 90 : Number(args.days);
  if (!Number.isFinite(days) || days < 0) throw appError('ARGS_INVALID', '--days 必须是非负数');
  const text = await readStdin();
  if (!text.trim()) throw appError('INPUT_INVALID', '请通过 stdin 提供卡片 JSON');
  return filterCards({ workspace: args.workspace, text, days, now: args.now });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await filterCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
