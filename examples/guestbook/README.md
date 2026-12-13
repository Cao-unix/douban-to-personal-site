# Public guestbook / 免登录留言簿

This optional service runs separately from GitHub Pages. The website contains the owner's posts. A database stores visitor messages. Each installation needs its own service and database.

## Setup

1. Edit `landing` in [worker.mjs](worker.mjs) to point to your published `#guestbook` page. Set `ownerName` to the display name in `site.config.mjs`. The worker derives the allowed browser origin from `landing`.
2. Create a separate D1 database and run [schema.sql](schema.sql) once. Bind it to a module worker under the name `DB`. The module uses the D1 prepared statement API. A compatible runtime also works.
3. Deploy [worker.mjs](worker.mjs) at the root of a public HTTPS host that allows visitors without sign-in. Open `/messages` in a browser. A new database should return `{"rows":[],"next":null}`.
4. Set `guestbook.endpoint` in [your local settings](../../site.example.mjs) to the complete URL ending in `/messages`. Restart the local dashboard, publish the website and test from the published URL. Local and offline previews have their own storage.
5. Post a short test message and refresh the page in a second browser. Verify that the message appears. Delete it in the first browser.

Messages are public immediately. Each response includes the nickname, body, date, message ID and optional work ID. Visitors keep a deletion key in their browser. The database stores only its hash. To moderate, review the `messages` table in the database dashboard, confirm the ID and remove the relevant row. Keep administrative credentials out of the website.

The service limits repeated posts and reserves the owner's name. Origin checks limit browser access, but automated clients can still submit spam. Monitor the database and usage limits. If you previously used GitHub Issues, existing threads stay on GitHub. They are not imported.

Run `node --test examples/guestbook/worker.test.mjs` from the repository root with Node.js 24 to exercise the handler against an in-memory SQLite database.

## 接入步骤

站主留言随网站发布。访客留言由独立服务保存，每个网站要使用自己的服务和数据库。

1. 修改 [worker.mjs](worker.mjs) 的 `landing`，填写自己的完整留言簿网址，以 `#guestbook` 结尾。将 `ownerName` 改成与 `site.config.mjs` 中 `name` 一致的名字。
2. 新建 D1 数据库，执行一次 [schema.sql](schema.sql)，将数据库以 `DB` 为名绑定到模块式 Worker。
3. 将 [worker.mjs](worker.mjs) 单独部署到允许匿名访问的 HTTPS 域名根目录。在浏览器打开 `/messages`，新数据库应返回 `{"rows":[],"next":null}`。
4. 将以 `/messages` 结尾的完整接口地址写入本地 `site.config.mjs` 的 `guestbook.endpoint`，重启管理页并重新发布。请在线上网站测试，本地预览和离线版独立保存留言。
5. 用两个浏览器测试，一个发布，另一个刷新后查看。回到发布所用的浏览器删除测试留言。

访客留言即时公开。页面显示署名、正文、时间和可选的关联作品。删除密钥保存在发布者的浏览器中，数据库只保存密钥的哈希。站主可在数据库管理界面查看 `messages` 表，核对 ID 后移除垃圾留言。请勿将管理凭据写入网站。

服务限制重复提交并保留站主署名。仍可能收到自动提交的垃圾留言，请定期检查数据和用量。如果之前启用了 GitHub Issues，历史留言仍保留在原仓库中，不会自动导入。
