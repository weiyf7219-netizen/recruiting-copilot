# 候选人台账写入约定

台账 `02-sourcing/dedup-ledger.csv` 是候选人的唯一事实源。所有 skill（收件、关键词寻源、简历评估、市场盘点转入联系等）都按本文写台账；各流程只在自己的 SKILL 里补充来源明细取值和状态差异。

## 基本规则

- 去重键 = **姓名 + 应聘岗位**（看板 `candidateId = JSON.stringify([姓名, rawRole])`）。
- 所有查询与写入统一走 `skills/recruit-board/scripts/ledger.mjs`：禁止手拼或手改 CSV 行，禁止把原因、日期或说明写进状态列。
- 先查重、再写入；写前可加 `--dry-run` 预演。
- 收件与寻源不要并行跑：`ledger.lock` 能防止并发写坏文件，但同一候选人被两个流程同时处理时，后写的状态会覆盖先写的业务字段。

## 命令

查看标准状态（以 CLI 输出为准）：

```bash
node skills/recruit-board/scripts/ledger.mjs statuses --workspace "<workspace>"
```

写前 / 联系前查重：

```bash
node skills/recruit-board/scripts/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" [--role "<role_id或岗位名>"]
```

新增或更新（可加 `--dry-run` 预演）：

```bash
node skills/recruit-board/scripts/ledger.mjs upsert --workspace "<workspace>" --role "<role_id或岗位名>" --name "<姓名>" --status "<标准状态>" --bg "<现职/背景>" --rating "<评级>" --round "<轮次>" [--resume "<路径>"] [--note "<事实与原因>"] [--platform-candidate-id "<平台:ID>"] [--source-detail "<来源明细>"] [--qualified-at "<YYYY-MM-DD>"] [--beisen-sync-id "<id>"] [--beisen-pushed-at "<时间>"] [--dry-run]
```

- `lookup` 支持 `role_id` 或岗位名，自动跨 `_shared/recruit-board.config.json` 的 `roleAliases` 查重，并带出既往备注（含未确认/失败记录）。
- `upsert` 兼容旧 9 列表头与 9+5 扩展列，保留原行 `rawRole`（维持 `candidateId` 与档案/事项关联稳定）。
- 命中终态阶段（`ended` / `joined`，如 `初筛不合适`、`已拒`、`已排除`、`入职`、`已入职`）默认受保护，直接覆盖会报错并退出（exit code `3`），除非用户明确要求覆盖并显式传 `--force-update`。
- 原行已推进到更高阶段时不降级状态，只通过 `--note` 补充后续事实。

## 列与标准状态

主 9 列（顺序固定）：

```text
序号,姓名,应聘岗位,现职/背景,评级,状态,来源轮次,简历路径,备注
```

- **序号**：由 `ledger.mjs` 自动接末行递增。
- **姓名**：平台打码名（`张**`）照原样写；同岗多个同姓打码名加后缀区分（如 `张**(后端)`）避免键碰撞。
- **应聘岗位**：可传 `role_id` 或 `CONTEXT.md` 岗位表里的岗位名；新增行写入标准岗位名，更新旧行保留原 `rawRole`。
- **评级**：⭐~⭐⭐⭐（命脉强 = ⭐⭐⭐）。
- **状态**：只能填 `ledger.mjs statuses` 列出的标准枚举值。常见语义：
  - 已核实联系成功 → `已打招呼`；BOSS 寻源收藏成功 → `已收藏`；
  - 待用户确认 → `待确认`；
  - 命中硬规则 → `初筛不合适` / `已排除`（原因写 `--note`，**绝不自动到平台点「不合适」**）；
  - 已进入更高阶段的状态不因后续尝试而回退。
- **来源轮次**：`YYYYMMDD` + 渠道入口，如 `20260709boss搜索` / `20260709liepin` / `20260709猎头` / `20260709内推`。
- **简历路径**：下载或归档后才填工作区内的相对路径，没有就留空。已核实属于候选人的外部文件或平台缓存截图，先用 `recruit-board/scripts/materials.mjs` 的 `importCandidateMaterial` 归档到 `runtime/resumes/local/` 并关联原人岗 ID；不留外部缓存路径。
- **备注**：技能摘要 + 关键判断 + 猎聘 `rid=<resume_id>`；发生过联系尝试时按下节格式记录。

9+5 扩展列（追加在 9 列末尾；`upsert` 首次写任一扩展字段时自动升级表头并保留旧行）：

| 列 | 含义 |
|---|---|
| `platform_candidate_id` | `<平台>:<平台候选人ID>`；平台前缀 `boss:` / `liepin:` / `zhaopin:` / `51job:` |
| `source_detail` | 来源明细；各流程在自己的 SKILL 里约定取值（如收件 `inbox`、关键词寻源 `keyword=关键词`） |
| `qualified_at` | 该次寻源/收件确认合格的日期 |
| `beisen_sync_id` | 推北森后的同步 ID |
| `beisen_pushed_at` | 推北森的时间 |

## 联系结果与未确认备注

| 结果 | 状态列 | `--note` / 备注 |
|---|---|---|
| 已核实成功 | 对应标准状态（`已打招呼` / `已收藏` 等）；已有更高状态不降级 | 执行时间、岗位、会话或消息证据、身份如何对上 |
| 平台明确失败 | 保持原业务状态 | `待人工核实：YYYY-MM-DD\|动作\|原因`（写明平台提示或脱敏诊断、时间、岗位） |
| 结果未确认 | 保持原业务状态 | `待人工核实：YYYY-MM-DD\|动作\|原因`（写明已核对但不足以下结论的证据） |

未确认与失败都**不重试、不记成功、不记失败**；后续去重先看 `lookup` 返回的备注，要重发须先核实上次未发出且本轮授权覆盖消耗。

补录后可用 `ledger.mjs lookup` 或 `actions.mjs workspace-overview` 核验条数与状态分布。
