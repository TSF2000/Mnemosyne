# Mnemosyne · 记忆用量

## 本地实时面板

仅在获准统计整个项目后使用。从项目根目录运行 `node v2/watch-usage.mjs`（Node 24），打开 `.local/live/index.html`。也可在 Windows 上运行 `./v2/start-live.ps1`。采集每 5 秒读取新增事件，无定时退出，关闭进程或 Ctrl+C 停止。暂停刷新只暂停网页。超过 15 秒没有心跳会标记快照。重启电脑后需重新启动采集。

以当前 Windows 项目根目录精确匹配 Codex 本地索引，含同根子会话和归档。仅扫描匹配文件的事件封套、计量数值和时间，用任务开始标记分组。没有可用计量的会话显示在缺失计数中。只在本地生成匿名化汇总，不上传。使用本机现有索引结构，索引格式变化需重新验证。只用于已授权的本地环境，不能充当安全隔离机制。

点击会话查看逐轮用量，按非缓存输入排序可定位值得精简的上下文。缓存包含在输入，推理包含在输出。记忆用量来自面板运行期间本项目恢复和检索命令实际输出的估算，不读取正文做历史回填。只统计具有会话标识的成功输出；可比基线缺失时节省量保持未知。记忆不重复加到 Codex 总计。页面、数值事件均在 .local，仅用于本机。严禁上传。

## 虚构示例

**[打开离线面板](preview.html)**　下载单个 `preview.html` 后直接在浏览器中打开，无需安装。代码托管网站可能只展示源码。示例只含虚构项目的 38 轮数据，不连接本地记忆库，不收集统计，也不会修改客户端设置。

选择日期柱查看当天的可比输入，展开轮次查看预算、检索和来源编号。可切换简洁、详细和静默状态栏，外观默认跟随系统。静默只隐藏状态栏，仍可主动查看面板。

## 在终端试用

在项目根目录运行以下命令，使用 Node 24，无需安装额外包。

```sh
node v2/terminal.mjs
node v2/terminal.mjs detail 2
node v2/terminal.mjs compact 3
node v2/terminal.mjs silent
```

轮次从 1 开始，按新到旧排列。第 2 轮缺少基线，第 3 轮用量增加，第 4 轮为空项目，第 6 轮未命中。静默模式不写标准输出或错误流。命令仅作离线演示，不注册全局命令，不向聊天插入信息。

## 怎样理解节省率

面板仅计算记忆输入。首轮从 2861 降至 71，节省 2790，降幅约 97.5%。下方旧示例使用总输入，从 2898 降至 108，差额相同，降幅约 96.3%。全量分母包含的内容不同。两组结果都不能代表真实项目表现或账单。

累计节省量只加总有可比基线的轮次。加权节省率用该差额除以这些轮次的基线总和。恢复条数和补查次数覆盖选定时段的全部轮次。日图跳过没有可比样本的日期。首轮之外的数字及来源编号由示例构造。

## 本地开发

`rounds.mjs` 提供 tracker()。每个可信会话独享一个实例，begin 参数与下方 start 相同。逐段 record 后，用 finish({restored,lookups,dedup,ms,empty,sources}) 结算一次。sources 只接受 S 加正整数的临时编号。将返回的轮次传给 terminal.mjs 的 formatRound 即可得到本地状态栏字符串。history() 只返回本会话的统计快照；切换项目、禁读或 clear() 清除内部队列，调用方同时丢弃旧快照与显示。不得用这些接口推断授权。浏览器构建入口只接受内置虚构示例。

```sh
node v2/build-preview.mjs
node v2/test-meter.mjs
node v2/test-rounds.mjs
node v2/test-terminal.mjs
```

构建会覆盖生成文件 preview.html，界面应修改 dashboard.template。可选浏览器测试 `node v2/test-dashboard.cjs` 需要本机可解析 Playwright 和已安装的 Chrome，设置 MNEMO_BROWSER 可改用其他已安装的浏览器通道。

在项目根目录使用 Node 24。以下工具不安装宿主集成。测试前准备普通目录 .local，不要使用目录联接。所有虚构探针仅适合可信的本地实验目录。

## 逐轮记忆用量

直接打开 [示例](demo.html)，展开各行查看预算与比较。运行 `node v2/test-meter.mjs` 验证示例和边界。修改模板后在根目录执行以下命令重新生成虚构示例。

```powershell
node --input-type=module -e "import {demoPage} from './v2/meter.mjs';import {writeFileSync} from 'node:fs';writeFileSync('v2/demo.html',demoPage())"
```

下例只演示内存统计。宿主为每个会话创建一次 session，每轮或项目切换调用一次 start。binding 和 task 是宿主提供的对象引用，不能用于认证。禁读、撤销和结束时调用 start(null,null,false) 使旧轮失效，并清空宿主显示。不要在浏览器、项目脚本或模型输出中信任自报授权。

```js
import {session} from './v2/meter.mjs';
const start = session();
const binding = {}, task = {};
const round = start(binding, task, true, {
  approved:true, binding, task, method:'v2', tokens:120
});
round.record('[来源 1] 虚构摘要');
round.record('\n[来源 2] 虚构补查');
const stats = round.read();
const page = round.html();
```

按实际交付顺序传入完整增量，每段只传一次。ASCII 计 1/3，其他码点计 1.5，累计向上取整。超 2000 返回 null，保留先前计数，调用方须整组跳过。无法确认实际交付或缺失用量时停用本轮。模块不读取数据库，不保存文本或自动写报告。render 可接收同一绑定下的数值汇总数组，调用者负责隔离与清除。真实派生文件只能放在 .local。

仅同任务、同绑定、同计量方式且获准的正数基线参与比较。常规基线只算记忆输入。虚构示例前两项另用相同任务的总输入作比较，预算条仍只计记忆。负节省显示增加，预算余量不计作节省。数字为估算，无法直接换算为账单。

## 系统隔离

`node v2/isolation-probe.mjs` 从两个同名虚构工作区启动进程和子进程，尝试打开对方私有文件。只有每次都收到 EACCES 才通过。普通目录切换不创建新身份。非零退出表示隔离未通过或测试不完整。在 Windows 上的 PowerShell 7 下运行 `./v2/test-container.ps1` 检查受限令牌和 AppContainer，详见[实验说明](ISOLATION.md)。禁止将任一探针用作正式启动器。

## 发布前检查

先准备普通目录 `.local`，在项目根目录运行 `node v2/test-git-audit.mjs`。回归测试只在 `.local` 下新建的虚构 Git 仓库内暂存和提交，保留测试目录供复核。用例覆盖模板和生成文件缺失、忽略规则失效、敏感文本、二进制内容、暂存版本与工作区不一致、越界暂存、历史告警和异常退出。

需要审查可信本地仓库时，运行 `node v2/git-audit.mjs`。脚本不暂存、不导出。摘要输出到终端，路径和提交编号等明细仅写入 `.local/git-audit-*/inventory.json`。若本地目录探针或报告路径未被忽略，或索引已包含该目录的文件，则输出 `NO_REPORT` 并阻断检查。

- `candidatesOK` 检查工作区候选是否齐全、是否有暂存删除，以及工作区和索引中的候选内容是否命中规则。模板与生成结果分别检查，构建一致性需另验。未暂存的新候选也可通过。
- `checkOK` 还要求忽略探针通过、暂存变更均在候选内、索引无审查名单外路径且允许落盘。退出码 0 表示上述检查通过，1 表示有阻断项，2 表示检查未完成。
- `historyCandidateAlerts` 按提交快照累计候选告警，`historyFlags` 还包括名单外路径。历史告警单列，不改变候选结论。仅候选文件执行正文规则检查，其他路径只清点元数据，未引用对象仅分类计数。忽略探针只反映本地生效规则。

`repositoryReviewRequired` 始终为真。规则可能漏报，退出成功不代表整库或历史可发布。发布前须人工逐项复核候选文件及其依赖，禁止批量暂存、复制整个工作区或携带 .git。
