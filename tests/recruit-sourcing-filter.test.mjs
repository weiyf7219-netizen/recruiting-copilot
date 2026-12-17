import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { filterCards } from '../skills/recruit-sourcing/scripts/filter.mjs';
import { markSeen } from '../skills/recruit-sourcing/scripts/seen.mjs';

async function makeWorkspace(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'recruit-sourcing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'runtime/sourcing'), { recursive: true });
  return root;
}

test('filter 用 seen 去重，弱ID可过滤，markSeen 写回后不再返回', async t => {
  const root = await makeWorkspace(t);
  const now = '2026-12-16T09:00:00+08:00';
  await writeFile(path.join(root, 'runtime/sourcing/search-seen.csv'), [
    'seen_at,role_id,platform,card_key,candidate_id,name,source_detail',
    '2026-12-15T09:00:00+08:00,ROLE-01,boss,boss:123,123,已看甲,keyword=alpha'
  ].join('\r\n') + '\r\n', 'utf8');

  const cards = [
    { platform: 'boss', candidate_id: '123', name: '已看甲' },
    { platform: 'boss', candidate_id: '456', name: '新人乙' },
    { platform: 'liepin', name: '弱标识丙', job: '工艺', company: '某公司' }
  ];
  const filtered = await filterCards({ workspace: root, text: JSON.stringify({ cards }), now });
  assert.equal(filtered.input_count, 3);
  assert.equal(filtered.new_count, 2);
  assert.equal(filtered.filtered_count, 1);
  assert.equal(filtered.cards[0].seen_key, 'boss:456');
  assert.equal(filtered.cards[1].id_quality, 'weak');

  const marked = await markSeen({
    workspace: root,
    roleId: 'ROLE-01',
    cards: filtered.cards,
    sourceDetail: 'keyword=alpha',
    now
  });
  assert.equal(marked.added, 2);
  const again = await filterCards({ workspace: root, text: JSON.stringify({ cards }), now });
  assert.equal(again.new_count, 0);
  assert.equal(again.filtered_count, 3);
});

test('markSeen 保留稳定ID、去重且写入 source_detail', async t => {
  const root = await makeWorkspace(t);
  const now = '2026-12-16T10:00:00+08:00';
  const cards = [
    { platform: 'liepin', resume_id: 'r-1', name: '甲' },
    { platform: 'liepin', resume_id: 'r-1', name: '甲重复' }
  ];
  const first = await markSeen({ workspace: root, roleId: 'ROLE-01', cards, sourceDetail: 'keyword=beta', now });
  assert.equal(first.added, 1);
  assert.equal(first.duplicates, 1);
  assert.equal(first.total, 1);
});
