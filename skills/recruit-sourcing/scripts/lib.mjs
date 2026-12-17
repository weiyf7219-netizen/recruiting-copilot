import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function appError(code, message, exitCode = 1) {
  return Object.assign(new Error(message), { code, exitCode });
}

/** Resolve a workspace directory and reject non-directories. */
export async function resolveWorkspace(workspace) {
  if (typeof workspace !== 'string' || !workspace.trim()) {
    throw appError('WORKSPACE_REQUIRED', '必须显式指定 --workspace');
  }
  const root = path.resolve(workspace);
  let info;
  try {
    info = await stat(root);
  } catch {
    throw appError('WORKSPACE_INVALID', '工作区目录不存在');
  }
  if (!info.isDirectory()) throw appError('WORKSPACE_INVALID', '工作区必须是目录');
  return root;
}

/** Join a relative path and refuse paths escaping the workspace. */
export function workspacePath(root, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    throw appError('PATH_INVALID', '工作区相对路径不能为空');
  }
  if (path.isAbsolute(relativePath)) throw appError('PATH_INVALID', '只允许工作区内的相对路径');
  const full = path.resolve(root, relativePath);
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw appError('PATH_INVALID', '路径超出工作区范围');
  }
  return full;
}

export async function readTextIfExists(root, relativePath) {
  const full = workspacePath(root, relativePath);
  try {
    return await readFile(full, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function writeTextAtomic(root, relativePath, text) {
  const full = workspacePath(root, relativePath);
  await mkdir(path.dirname(full), { recursive: true });
  const temp = `${full}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temp, text, 'utf8');
  await rename(temp, full);
}

export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function shortHash(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

export function cardIdentity(card) {
  const platform = normalizeText(card?.platform).toLowerCase();
  if (!platform) throw appError('CARD_INVALID', '候选人卡片缺少 platform');
  const rawId =
    card.platformCandidateId ??
    card.platform_candidate_id ??
    card.candidate_id ??
    card.candidateId ??
    card.resume_id ??
    card.resumeId ??
    card.geekId ??
    card.id ??
    '';
  const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
  if (id) return { platform, id, id_quality: 'strong', seen_key: `${platform}:${id}` };
  const weakSeed = [platform, normalizeText(card.name).toLowerCase(), normalizeText(card.job).toLowerCase(), normalizeText(card.company).toLowerCase()].join('|');
  return { platform, id: '', id_quality: 'weak', seen_key: `${platform}:weak:${shortHash(weakSeed)}` };
}

export function parseSimpleCsv(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some(cell => cell !== '')) rows.push(row);
  }
  return rows;
}

export function csvEscape(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function serializeSimpleCsv(header, rows) {
  const lines = [header, ...rows].map(row => row.map(csvEscape).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) throw appError('ARGS_INVALID', `无效参数：${token}`);
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

export async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

export function outputJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function failJson(error, argv = []) {
  const code = typeof error?.code === 'string' ? error.code : 'SOURCING_FAILED';
  const message = String(error?.message ?? '操作失败').replace(/[A-Za-z]:\\[^\s'"]+/g, '<path>');
  process.stderr.write(`${JSON.stringify({ error: { code, message } })}\n`);
  process.exitCode = typeof error?.exitCode === 'number' ? error.exitCode : 1;
  void argv;
}
