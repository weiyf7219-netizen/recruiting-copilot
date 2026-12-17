---
name: recruit-inbox
description: >
  四平台收件：读取平台当前未读列表，逐人看会话/简历、初筛、写台账、执行合格后的平台动作并收口未读。
  不建本地未读数据库，不保存跨轮水位；当用户说"处理今天的收件/未读"时使用。
---

# recruit-inbox —— 四平台收件

## 前置

- 已读 `CONTEXT.md` 的岗位表、初筛硬规则和「写操作授权」；
- 平台列表/未读读取必须通过对应 CLI，不手工滑浏览器；
- 不维护本地水位或时间窗口状态，不手工清历史未读。

## 1. 读取未读列表（只看平台当前返回的有限结果）

- BOSS：
  ```bash
  boss list --unread --json
  ```
  默认只读首屏窗口，不传 `--all`；不要在默认收件中滚动全量历史。
- 猎聘：
  ```bash
  liepin chatlist --unread --json
  ```
  默认单页 30 条，不传 `--all`。
- 前程：
  ```bash
  job51 inbox list --unread --json
  ```
  不打开历史会话，不做全量翻页。
- 智联：
  ```bash
  zhaopin im list --unread --exclude-weakening --json
  ```
  `--exclude-weakening` 遇到灰色历史未读就停止；灰色历史行不得打开。

Agent 只看 CLI 返回的 compact 列表；不读取整段历史聊天，不手工滚动列表。

## 2. 逐人处理

对列表中每一个未读：

1. 在当前处理记录里记住会话/候选人标识；同一轮或下一批重列时若仍出现，先核对是否已处理，不重复执行写动作；
2. 读最近消息或简历（旧会话里出现新回复时只读最近尾部，不灌整段历史）；
3. 按 `CONTEXT` 硬规则 + 岗位内部档案初筛；
4. 台账按 [`台账写入约定`](../recruit-board/references/ledger.md) 写入：先 `ledger.mjs lookup` 查重，再用 `ledger.mjs upsert`。本流程扩展列按需写：
   - `platform_candidate_id`：`boss:/liepin:/zhaopin:/51job:` 前缀；
   - `source_detail=inbox`；
   - `qualified_at`：收件合格日期；
   - 北森推送后写 `beisen_sync_id` / `beisen_pushed_at`；
5. 按平台和授权执行合格动作：
   - BOSS：先通过 `boss action history` 或聊天上下文确认我方从未主动发过消息；合格且从未外发时，才按固定话术发送一次：
     `您好，方便发一份简历过来吗`；已发或无法确认则不发；
   - 猎聘：有 `resume_id` 时可 `liepin request-resume <resume_id>`；不发普通聊天消息；处理完用 `liepin chatmark <im_id> --confirm` 收口；
   - 前程：合格无简历可 `job51 invite --name <姓名> --confirm`；不自动发普通聊天消息；
   - 智联：当前没有独立索要/邀投递命令，合格无简历记录待人工，不伪造动作；
6. 未确认或失败：按台账约定保持原状态、不重试、不记成功，并在备注写 `待人工核实`。

BOSS 蓝领自动约面是收件内的可选子流程，默认关闭；必须同时满足 `CONTEXT.write_auth.boss.interview_invite` 与 `boss-invite-policy.yaml` 的 `enabled` 才可执行，具体以后续 reference 为准。

## 3. 批次与收口

- 按列表返回的 compact 行处理；高流量岗位分批次，每批处理完重新列未读；
- 平台未读收口仍由平台动作完成（打开会话或猎聘 `chatmark --confirm`）；
- 不因为平台总共还有历史未读就继续向历史滚动；旧未读留在平台，需要时另起明确的历史积压任务；
- 不写本地水位文件，不声称已永久记住上次做到哪。

## 4. 输出

汇报：平台、本次读取条数、已处理/跳过/剩余、合格数、各平台动作结果、待人工核实项；不把“看过多少人”当成绩效。

## 当前版本边界

- 收件不依赖本地窗口脚本或状态文件；
- 智联 `--exclude-weakening` 用于排除灰色历史未读；
- 不手工清空历史未读；历史积压需要单独显式任务。
