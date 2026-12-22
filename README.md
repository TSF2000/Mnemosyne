# Mnemosyne

Read-only context retrieval for OpenAI Codex projects. Search local project notes first, then look up missing keywords in indexed conversations. Each excerpt includes a source reference.

[中文说明](#中文说明) · [License](#license)

## V2 usage dashboard

Download the [offline demo](v2/preview.html) and open it in a browser, or run `node v2/terminal.mjs` with Node.js 24. Both demos use synthetic data. Live collection is optional and requires permission to read project usage events. The Windows isolation probes are experimental.

[中文使用说明与测试步骤](v2/README.md) · [离线面板](v2/preview.html)

## Try it

Use Node.js 24 with built-in SQLite. No npm install, Codex login or existing database is required for the demo.

```sh
node demo.mjs
```

The demo creates temporary synthetic databases, checks results and removes them. Expected output:

```text
[session/a] Cache uses SQLite。
[alpha:8] 过期时间为 30 分钟。
```

## Query an existing index

Save this as `query.mjs` beside `recall.mjs`, edit the project and paths, then run `node query.mjs`.

```js
import { recall } from './recall.mjs';

const result = recall({
  project: 'example',                  // Engram project name
  projectPath: 'C:/work/example',      // path recorded by Obelisk
  memory: './.local/engram.db',
  history: './.local/obelisk-codex.sqlite',
  keywords: ['cache', '过期时间'],
  budget: 2000
});
console.log(result.text);
console.error(result.missing, result.tokens);
```

Either database may be omitted. Missing files are skipped. Use trusted, reviewed data only. The reader targets the schemas of [Engram 3.8.0](https://github.com/Gentleman-Programming/engram/tree/v3.8.0) and [Obelisk](https://github.com/xiwanzi/Obelisk-For-Codex/tree/8f8761b61ea0312fc565fa0f28237448b8ddd41f). Both are MIT-licensed and installed separately.

- Use 1–32 distinct, case-sensitive literal keywords. A match does not guarantee a complete or current answer.
- Notes are scoped by project name, ordinary history by case-insensitive project path. Use unique names and paths. Filtering is not an access control boundary.
- The default 2,000-token budget estimates text and references using ⅓ per ASCII character and 1.5 per other code point. Actual tokenizer counts vary.
- This preview does not import conversations, start a server or inject results into Codex. Output may contain sensitive text. Review it before sharing or using it in a prompt.

## Verify retrieval and preview filtering

Run `node test-reviewed-recall.mjs` to check project filtering, source labels and all-or-nothing inclusion of reviewed groups at the budget boundary. The test builds temporary SQLite fixtures.

Run `node test-semantic.mjs` to exercise `extract(text, role)` from `semantic-preview.mjs`. This experimental Chinese text filter flags some sensitive blocks and masks common identifiers. It can miss private data. Use synthetic input and review every excerpt before sharing.

Only the `recall.mjs` CLI reports estimated delivery counts to a running local dashboard with a recent heartbeat and a valid session ID. Calling `recall()` directly does not record deliveries.

## 中文说明

Mnemosyne 为 Codex 项目按需找回上下文。先查项目笔记，再从历史索引补齐未命中的关键词。结果标注来源，例如 `alpha:8` 表示会话 alpha 的第 8 行。

使用 Node.js 24 运行 `node demo.mjs` 即可体验。示例只使用临时模拟数据，无需安装其他依赖。查询已有索引时，将上面的代码保存为 `query.mjs`，修改项目名、索引记录的项目路径和数据库路径，再运行 `node query.mjs`。两个库可只提供一个，缺失文件会被跳过。

检索支持 1 至 32 个区分大小写的关键词。默认预算为估算的 2000 token，包含来源。笔记按项目名过滤，普通历史按路径过滤，路径不区分大小写。请避免项目重名或路径混用。当前预览版不导入聊天记录，也不自动注入上下文。检索结果可能含敏感信息，分享前请人工复核。

## License

Mnemosyne is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).
