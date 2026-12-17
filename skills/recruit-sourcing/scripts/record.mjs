import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  appError,
  failJson,
  outputJson,
  parseArgs,
  readStdin
} from './lib.mjs';
import { markSeen } from './seen.mjs';

function parseCardsPayload(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw appError('INPUT_INVALID', 'stdin 必须是 JSON');
  }
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.cards)) return value.cards;
  throw appError('INPUT_INVALID', '输入必须是卡片数组，或包含 cards 数组的对象');
}

/** Record evaluated cards into the local seen table. */
export async function recordCLI(argv) {
  const args = parseArgs(argv);
  if (!args.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  if (!args.role) throw appError('ARGS_INVALID', '必须指定 --role');
  const text = await readStdin();
  if (!text.trim()) throw appError('INPUT_INVALID', '请通过 stdin 提供卡片 JSON');
  const cards = parseCardsPayload(text);
  return markSeen({
    workspace: args.workspace,
    roleId: args.role,
    cards,
    sourceDetail: args['source-detail'] ?? '',
    now: args.now
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await recordCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
