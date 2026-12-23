# AGENTS.md — pi-provider-hub

本仓库是 pi 扩展 `pi-provider-hub-multi` 的源码仓库，也是发布源：

- 仓库路径：`D:\project\user\pi\pi-provider-hub`（git remote：`git@github.com:Sunrisies/pi-provider-hub.git`）
- 本机 pi 实际加载的调试副本：`C:\Users\hover\.pi\agent\extensions\pi-provider-hub`
- `C:\Users\hover\dep-scan\pi-provider-hub` 可能是过期的临时副本，不要作为发布源。
- pi 运行时：`C:\nvm4w\nodejs\node_modules\@earendil-works\pi-coding-agent`（当前 1.8.0）；扩展通过 pi 的 jiti 直接加载 `.ts`，源码 import 必须带 `.ts` 后缀。

## 开发约束

- 运行环境 Node >= 20，无构建步骤，`package.json` 的 `files` 决定发布内容（`index.ts`、`src/`、`README.md`、`LICENSE`），`test/` 和 `scripts/` 不发布（`scripts/build-catalog.mjs` 仅仓库内维护目录快照用）。
- 发版前必须全绿：
  - `npm test`（当前 65 个用例，含 `test/pi-smoke.test.ts` 用真实 pi 1.8.0 CLI 在临时 agent 目录加载扩展并校验 `--list-models`）
  - `npm run typecheck`
- `@earendil-works/pi-coding-agent` 和 `@earendil-works/pi-tui` 的 devDependency 固定为与运行时一致的 `1.8.0`；升级 pi 时同步它们并重跑测试。
- 模型元数据目录来自 models.dev 快照：`npm run build:catalog` 重新生成 `src/catalog-data.ts`（或 `node scripts/build-catalog.mjs <本地 api.json>`）。
- 修改扩展后想在本机 pi 里实测：把 `src/`、`index.ts`、`package.json`、`README.md` 同步到上面的“调试副本”，重启 pi。调试副本不在仓库里，不要提交。

## 版本号规则

- 项目处于 `0.x`：向后兼容的新功能、修复走 patch（例如 `0.3.0` → `0.3.1`），不要随意升 minor（`0.4.0`）；minor 留给不兼容变更。
- 用 `npm version patch --no-git-tag-version` 同时更新 `package.json` 和 `package-lock.json`；除非用户指定版本号。

## 发布流程

1. `cd D:\project\user\pi\pi-provider-hub`，先看 `git status` / `git diff`，再跑 `npm test` 和 `npm run typecheck`，必须全部通过。
2. 确定版本号并执行 `npm version patch --no-git-tag-version`。
3. `npm publish --access public`。
   - npm 账号开了 2FA，本机发布会返回 `EOTP`，需要在浏览器里点一次确认。
   - 在 agent 的非交互 shell 里 npm 不会弹浏览器（会直接报 `EOTP`）。本机可用 `%USERPROFILE%\.pi\agent\npm\node_modules\node-pty` 启动伪终端运行 `npm publish --access public`；输出出现 `Press ENTER to open in the browser...` 时向子进程写入 `\r`，默认浏览器会弹出 npm 验证页，让用户在页面上确认。npm 版本为 12.x。
   - 发布成功时 npm 通常返回 202 Accepted 并提示 `Your package is being processed and may take a few minutes to become available.`，不能只看退出码 0。
4. 轮询确认真正上线（可能有几十秒到几分钟延迟）：
   - 访问 `https://registry.npmjs.org/pi-provider-hub-multi`（用 `?ts=<时间戳>` 或 `Cache-Control: no-cache` 绕过缓存），确认 `versions` 出现新版本且 `dist-tags.latest` 指向它。
   - 或者等注册表生效后跑 `npm view pi-provider-hub-multi version --prefer-online`。
5. 线上确认后提交并推送到 GitHub：
   - `git add <改动文件>`
   - 提交信息用中文 Conventional Commits 风格，参照 `git log`，例如 `feat: 模型选择改为可滚动勾选列表`
   - `git tag -a vX.Y.Z -m "vX.Y.Z"`
   - `git push origin main --follow-tags`
6. 把新版本同步到本机调试副本 `C:\Users\hover\.pi\agent\extensions\pi-provider-hub`，提醒用户重启 pi。
7. 发布后如果站点里还有旧版本写入的模型元数据，在 pi 里对相应站点执行 `/providers refresh <id>`；勾选列表会预勾选已有模型，直接 Enter 确认即可按新逻辑重算，不需要删除站点。

## 权限与安全

- 只有用户在当次对话里明确要求“提交 / 推送 / 发布 / 打 tag”时才执行对应操作，不要因为流程写在这里就自动执行。
- 不要把 API Key、`~/.npmrc` 的 token 或任何凭据写进仓库文件、日志或回复；测试配置只读并使用掩码。
- 不要修改用户 `~/.pi/agent/provider-hub.json` 里的站点/密钥，除非用户明确要求代跑刷新。
