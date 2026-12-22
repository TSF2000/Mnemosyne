# Windows 隔离实验

P2 尚未通过。仅在可信的独立非管理员测试环境中使用虚构文件。不要用这些探针启动正式任务，也不要接入真实记忆库。

在项目根目录准备普通目录 .local，使用 Node 24 和 PowerShell 7 分别运行以下命令。

~~~powershell
node v2/isolation-probe.mjs
./v2/test-container.ps1
~~~

第一项检查仅切换工作目录时的访问边界。第二项测试受限令牌和 AppContainer。对照进程必须能访问样本，受限父子进程都要实际运行并分别验证跨工作区访问遭拒。进程无法启动、超时或缺少子进程结果均不能证明隔离有效。将本机测试记录保存在 Git 忽略的 .local 目录中。
