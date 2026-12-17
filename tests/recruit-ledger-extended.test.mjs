import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LEDGER_FULL_COLUMNS, parseCSV } from '../skills/recruit-board/model.mjs';
import { lookupCandidates, serializeCSV, upsertCandidate } from '../skills/recruit-board/scripts/ledger.mjs';

const context = [
  '# 合成工作区',
  '',
  '## 在招岗位与优先级',
  '| role_id | 岗位 | 优先级 | 状态 |',
  '|---|---|---|---|',
  '| ROLE-01 | 合成岗位 | 常规 | 在招 |',
  ''
].join('\n');

async function makeWorkspace(t, header = LEDGER_FULL_COLUMNS) {
  const root = await mkdtemp(path.join(tmpdir(), 'recruit-ledger-ext-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, '02-sourcing'), { recursive: true });
  await writeFile(path.join(root, 'CONTEXT.md'), context, 'utf8');
  await writeFile(path.join(root, '02-sourcing/dedup-ledger.csv'), serializeCSV(header, [], { bom: true, eol: '\r\n' }), 'utf8');
  return root;
}

test('9+5 台账支持扩展字段、已收藏状态与 lookup 读取', async t => {
  const root = await makeWorkspace(t);
  const result = await upsertCandidate({
    workspace: root,
    role: 'ROLE-01',
    name: '合成甲',
    status: '已收藏',
    bg: '3年岗位经验',
    platformCandidateId: 'boss:abc',
    sourceDetail: 'keyword=工艺;company=S公司',
    qualifiedAt: '2026-12-16',
    beisenSyncId: '',
    beisenPushedAt: ''
  });
  assert.equal(result.action, 'insert');
  assert.equal(result.row.platformCandidateId, 'boss:abc');
  assert.equal(result.row.sourceDetail, 'keyword=工艺;company=S公司');
  const text = await readFile(path.join(root, '02-sourcing/dedup-ledger.csv'), 'utf8');
  assert.ok(text.startsWith('\uFEFF' + LEDGER_FULL_COLUMNS.join(',')));
  const rows = parseCSV(text);
  assert.equal(rows[0].length, 14);
  const found = await lookupCandidates({ workspace: root, name: '合成甲', role: 'ROLE-01' });
  assert.equal(found.matches[0].platformCandidateId, 'boss:abc');
  assert.equal(found.matches[0].status, '已收藏');
});

test('旧9列台账未被覆盖，首次带扩展字段写入时升级为14列并保留旧行', async t => {
  const legacyHeader = ['序号', '姓名', '应聘岗位', '现职/背景', '评级', '状态', '来源轮次', '简历路径', '备注'];
  const root = await makeWorkspace(t, legacyHeader);
  await writeFile(path.join(root, '02-sourcing/dedup-ledger.csv'), serializeCSV(legacyHeader, [
    ['1', '旧人', '合成岗位', '背景', 'A', '已回复', 'R1', '', '旧备注']
  ], { bom: true, eol: '\r\n' }), 'utf8');

  const kept = await upsertCandidate({ workspace: root, role: 'ROLE-01', name: '旧人', status: '已约谈', note: '更新' });
  assert.equal(kept.row.platformCandidateId, '');
  let rows = parseCSV(await readFile(path.join(root, '02-sourcing/dedup-ledger.csv'), 'utf8'));
  assert.equal(rows[0].length, 9);
  assert.equal(rows[0][8], '旧备注；更新');

  const upgraded = await upsertCandidate({ workspace: root, role: 'ROLE-01', name: '旧人', status: '已收藏', platformCandidateId: 'boss:old' });
  rows = parseCSV(await readFile(path.join(root, '02-sourcing/dedup-ledger.csv'), 'utf8'));
  assert.equal(rows[0].length, 14);
  assert.equal(rows[0][8], '旧备注；更新');
  assert.equal(rows[0][9], 'boss:old');
  assert.equal(rows[0][1], '旧人');
});
