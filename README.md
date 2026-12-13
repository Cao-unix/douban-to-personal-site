# Turn Your Douban Collection into a Personal Website

[中文使用指南](README.zh-CN.md) · [Live example](https://cao-unix.github.io/myfantasy/) · [Download the source](https://github.com/Cao-unix/douban-to-personal-site/archive/refs/heads/main.zip)

Build a monthly timeline of the films and series you watched, books you read, albums you heard and games you played. Visitors can browse by month, search by title or creator, explore five-star picks and leave public messages about individual works.

The site runs as static files on GitHub Pages. A small local dashboard handles sync, preview and publishing. The dashboard and website use Chinese labels. The local tools need no npm packages or Douban password. To accept messages without sign-in, connect a separate [guestbook service](examples/guestbook/).

![Local dashboard with example data](docs/manager.png)

## Run it locally

Install [Node.js 22 or newer](https://nodejs.org/) and [FFmpeg](https://ffmpeg.org/download.html) with WebP support. Make sure `node` and `ffmpeg` work in a new terminal.

**Windows** — Download and unzip the source, then double-click `管理网站.cmd`. Keep its terminal open while using the dashboard.

**macOS, Linux or Windows terminal**

```sh
git clone https://github.com/Cao-unix/douban-to-personal-site.git
cd douban-to-personal-site
npm run manage
```

1. Enter your display name, Douban profile URL or ID, a **separate** GitHub repository name such as `your-login/collection`, and an optional sentence. The wizard saves `site.config.mjs` on this computer. You can preview without creating the repository.
2. Click **更新豆瓣** (sync). It reads public completed collections and caches covers. Large libraries can take several minutes. Keep the terminal open.
3. Click **本地预览** (local preview). The dashboard shows local and publishable counts separately. Check the timeline and ratings. Press `/` to search, the arrow keys to change works, and Esc to close a detail view.

## Publish on GitHub Pages

Install [Git](https://git-scm.com/downloads) and [GitHub CLI](https://cli.github.com/). Sign in with the account that owns your website repository. Choose a new, empty, public repository with `main` as its default branch. Replace `your-login/collection` with the value from setup.

```sh
gh auth login
gh repo create your-login/collection --public
```

If you already have an empty website repository, skip the second command. For SSH, the account's GitHub SSH key must work on this computer. For HTTPS, the publisher uses the GitHub CLI credential helper.

Click **发布到 GitHub** (publish) and check the destination before confirming. The publisher builds a fresh directory of public files, pushes it to `main`, and enables Pages from the branch root on first deployment. Keep other projects out of this repository. Each subsequent deployment replaces the generated site tree. The publisher refuses unrelated repositories and does not force-push.

The site appears at `https://your-login.github.io/collection/` after GitHub finishes building it. **线上网站** opens that address. Updating Douban locally never publishes automatically.

## Make it yours

- Edit `site.config.mjs` and restart the dashboard to change the display name, sentence or website repository. See [the example configuration](site.example.mjs). Treat these settings as public and keep secrets out of this file. Use a separate project directory for a different Douban account.
- Replace the default star field with an image you can publish by saving `assets/background.webp`. A wide image with a dark left side works well. The live example uses a separate layered wallpaper, which is excluded from this source distribution.

### Guestbook

Add or replace the optional `guestbook` field inside the object exported by `site.config.mjs`. Restart the dashboard and publish again after editing.

```js
guestbook: {
  endpoint: 'https://example.org/messages',
  posts: [
    { date: '2026-01-01', body: 'Welcome to my collection.' },
    { date: '2026-01-02', body: 'What should I read next?' }
  ]
},
```

- **Owner posts** appear above visitor messages in the order listed, signed with your site's `name`. Omit `posts` to leave this section empty. Set `quote` and `footerQuote` to `''` to keep the header and footer clear.
- **Messages without sign-in** require a live service. Deploy the [example backend](examples/guestbook/) separately and replace the sample `endpoint` with its public HTTPS message URL. Leave out credentials, query strings and fragments. Anyone can read posted messages. Visitors can delete their messages in the same browser while it retains the deletion key.
- **Legacy GitHub Issues** mode applies only when `endpoint` is empty or omitted. Enable Issues on the website repository for this mode. Visitors sign in on GitHub to post. Open issues with titles starting with `留言 · ` appear on the site. Closing an issue hides it from the site while leaving the thread accessible on GitHub.
- **Local and offline previews** keep visitor messages separate from the public service, even with an endpoint configured.

## Commands

| Command | Result |
| --- | --- |
| `npm run setup` | Configure a new copy without overwriting an existing personal configuration |
| `npm run manage` | Launch the local control panel and preview server |
| `npm run sync` | Update the public archive and covers, then rebuild locally |
| `npm run sync:full` | Recheck every public page, including older ratings |
| `npm start` | Preview at [localhost](http://127.0.0.1:4173/) |
| `npm run build` | Write the public files to `dist/` and the portable preview to `offline.html` |
| `npm run deploy` | Publish the current public archive directly, without an extra prompt |
| `npm test` | Run isolated parser, privacy, setup, dashboard and publishing tests |

## Privacy and troubleshooting

- The public archive includes titles, creators, years, covers, URLs, dates and personal star ratings. The parser excludes personal reviews. No cookies or login credentials are needed for Douban.
- Public pages can show fewer entries than the total on your profile. The importer never invents missing records. A quick update can miss older edits. Run a full check after changing old ratings or visibility. If old IDs disappear, review `data/works.json` before publishing. Git history may retain previously published material.
- If Douban blocks a request or a cover fails, the sync stops and preserves the last successful archive. Check the log, try again later, or verify FFmpeg is on your PATH. Douban markup may change.
- Keep `.cache/`, `offline.html`, `site.config.mjs` and your working directory private. The offline file can include local-only entries. The dashboard binds to loopback and uses a separate local guestbook. Preview messages are never uploaded.

## License

The program is available under the [MIT license](LICENSE). [Manrope](assets/fonts/manrope-OFL.txt) has its own font license. The bundled sky backdrop was generated for this project. The code license does not cover Douban content, cover art, personal archives or third-party wallpapers.
