# PS Bridge

[下载 1.0.0.5beta 安装包 · Windows x64](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.5beta/PS-Bridge-1.0.0.5beta-win-x64.exe) · [版本说明与 SHA256 校验](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.5beta)

### 1.0.0.5beta · 界面与安装更新

- 桌面端「主页设置」新增加密导出和导入，支持迁移 API 密钥、布局与插件预设。[配置迁移说明](操作指南.md#加密迁移配置)
- 覆盖安装也可以更改程序位置，已有 API 配置、提示词和交接目录会保留。
- 插件「写词与批量生成」现在可整行点击。桌面端「刷新额度」移到运行概览右下角。
- 晴蓝和暖雾两套主题统一圆角与玻璃效果，修复用量翻页残影及高 DPI 缩放下的按钮重叠。

### 2026-12-18 同版本更新 · 人物主体对齐

已安装早期 1.0.0.5beta 的用户，请重新下载上方安装包并覆盖安装。版本号保持不变，可通过发布页的 SHA256 区分安装包。

- 在「生成 → 图层调整」开启「自动对齐 · 优先人物主体」，以图层或选区为参考生成时，自动校正位置、大小和轻微旋转。修复了有选区时变换可能没有应用到新图层的问题。
- 已有成图可在「校色与对齐」选择「人物主体对齐」，也可框选人物以减少背景干扰。姿态变化较大时，使用「人物两点对齐」指定两组对应点，预览后确认生成副本。[查看操作步骤](操作指南.md#人物主体对齐)
- 修复桌面应用打开 API 设置时找不到 ProtectedData，以及部分提交时 doc 尚未初始化的问题。网络连接失败时会显示更具体的原因。

### 安装与交接目录

本次测试版修复了首次启动时旧缓存清空草稿的问题。面板会在本机保存草稿与恢复副本，主动清空仍会生效。安装前请退出托盘程序并关闭 Photoshop。

新安装默认放在 `D:\Program Files\PS Bridge`，交接目录默认为其中的 `Exchange`。没有 D 盘时默认放在当前用户的本地程序目录。首次安装和覆盖安装均可手动填写或浏览选择程序位置。选择上级目录时会自动补全 PS Bridge。升级默认沿用原位置，改位置后会更新快捷方式和卸载入口，原交接目录与作品留在原处。请只选择自己信任的专用目录。

两端自动使用同一个交接目录。可在桌面「交接目录 → 更改目录」或插件「连接 → 更改目录」切换。桌面应用会自动重连，旧目录的图片和任务不会迁移。卸载时可保留偏好与 API 设置，交接目录始终保留。

![PS Bridge](panel/panel-icon.png)

由南城pp制作的 Windows 桌面助手与 Photoshop CEP 插件。支持多渠道出图、提示词回填、选区重绘、自动校色和置入、成图回看及独立图层拆分。

## 宣传片

[![点击观看 PS Bridge 宣传片](docs/promo-cover.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo.mp4)

33 秒，1080p。快速了解安装引导、Photoshop 连接、成图预览和自定义排序。[观看配乐版](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo.mp4) · [下载无声版](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo-Silent.mp4)

## 历史版本 · 1.0.0.4 桌面应用版

[下载 Windows x64 安装包](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.4-desktop/PS-Bridge-Assistant-1.0.0.4-win-x64.exe) · [发布说明与校验文件](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.4-desktop) · [使用指南](操作指南.md)

- 在 Windows 的「已安装的应用」中卸载，默认保留 API 配置和面板偏好。通过「主页设置 → 背景与效果」选择照片、底色、柔光或磨砂。
- 「图层调整」支持原比例、标准扩边和方形扩边。可选灰阶色卡、RGB 剪贴曲线、局部校色、网格对齐、细节补偿和三维 LUT。
- 「提示词 → 写词与批量生成 → 修图对话」可选语言模型并逐轮回填。新对话独立。交接目录直接显示成图缩略图。
- 发布标签中的 desktop 用于区分同版本的两次构建。原安装包仍可在历史发布中下载。

### 1.0.0.4 初版

[下载安装包与校验文件](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.4) · [使用指南](操作指南.md)

- Photoshop CEP 插件面板与 Windows 桌面助手全面升级为 Apple 风格视觉体系（Liquid Glass 毛玻璃卡片、System Blue 配色、iOS 开关、统一弹窗样式与主次按钮层级）。
- 优化页面与卡片切换动画：顶部 Segmented 弹性滑动胶囊、平滑横向切页与卡片错峰进场、卡片折叠高度过渡与摘要微标、拖拽排序 FLIP 平滑补位，桌面端开启双缓冲绘制并同步升级侧边栏图标状态与切页缓动。
- 优化常用交互细节：「Photoshop 来源」改为 2×2 可点选大芯片；提示词支持实时字数统计与 `Ctrl+Enter` 快捷提交；点击已选中分页自动滚回顶部；本地参考图拖放高亮提示。

## 1.0.0.3 更新

[下载安装包与校验文件](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.3) · [使用指南](操作指南.md)

- 「生成 → 图层调整」增加手动校色、对齐、可编辑剪贴校色、蒙版精修与选区库。选区库使用手绘选区和 PSD 通道。
- 「生成 → 提示词 → 写词与批量生成」提供对话、优化对比、预算提醒、选片、多文档和文件夹批处理。
- 「参考图」增加用途和标注。成图预览支持原图对比、局部修复、元素切开与合并。
- 「连接 → 交接目录」增加项目图库、任务看板、服务验证、置入自检和工作区。「成图缓存」可以锁定任务、恢复误清内容。
- 桌面交接目录新增任务看板。即梦官方和 RunningHub 有有效回执时可查询远端任务。

## 1.0.0.2 更新

- 托盘菜单可打开助手、交接目录和反馈问卷，也可在当前任务完成后重启或退出。Photoshop 插件弹窗可点击遮罩关闭，处理中会保留弹窗。
- 提示词、图层、选区和本地参考图支持任意组合提交。角色写词和半合成写词只提交角色名及当前图层，结果自动回填。
- 生成后自动置入 Photoshop，保留蒙版、原图和校色后预览。可回看、定位或重新置入，也支持按总大小清理成图缓存。
- 新增 RunningHub 图像服务和 Gemini 8K 放大。图层调整中可以查看黑白差异蒙版，并将成图新增元素生成为独立图层。

## 1.0.0.1 更新

桌面与开始菜单快捷方式的悬停说明统一为「打开 PS Bridge」。

## 1.0.0.0 更新

修复桌面助手左上角图标花屏。主页设置可显示、隐藏或移动额度区。侧边导航支持完整排序，反馈与帮助、制作人和 GitHub 项目三项常驻。原有排序会自动补齐新增项。

## 安装与使用

1. 在 [Releases](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/latest) 下载 Windows x64 安装程序与 SHA256 校验文件，核对哈希。程序未进行商业代码签名。
2. 保存 Photoshop 文档，关闭旧版助手或在重新登录 Windows 后运行安装程序。安装会为当前用户添加桌面和开始菜单快捷方式、独立 Node.js 运行时及 CEP 插件，并将 CSXS.11 和 CSXS.12 的 PlayerDebugMode 设为 1。该设置允许加载同一运行时的其他未签名扩展，请只使用可信扩展。
3. 启动助手，可跳过教程，也可在侧边栏重新查看。重启 Photoshop，在「窗口 → 扩展功能（旧版）」打开面板，两端自动连接。
4. 在「API 设置」配置供应商。在插件选择素材及出图服务，确认上传内容后生成并自动置入。可从「待置入」回看成图。外部服务可能计费。

## 兼容范围

目标为 Windows x64 上提供 CEP 11 或 12 的 Photoshop 23.x 至 27.x（2022–2026），需要 Windows PowerShell 5.1 和 .NET Framework 4.8。不同版本的菜单、扩展加载和部分 JSX 命令可能有差异。未逐版本做真机验证。网页自动化依赖网站页面结构和本人登录状态。

## 额度与数据

「API 设置 → 额度与用量」可设置每个服务的本机月调用次数和累计总次数。0 表示不限制，统计成功调用，不拦截请求。已支持的余额查询约每五分钟更新，双端可手动刷新。平台只返回余额时不反推历史充值总额。New API 兼容查询只在指定服务或手动勾选后向服务同域请求。网络异常时保留上次结果及时间。

密钥、用量、浏览器登录和面板偏好存储在本机。API 配置首次读取时迁移到当前 Windows 用户的 DPAPI 加密存储，验证解密一致后替换旧文件。加密后的配置无法直接交给旧版读取。交接目录包含原图、提示词、任务和日志，切勿公开或作为仓库上传。生成或优化会把所选素材发给相应服务，使用前请确认有权处理这些素材。反馈不会自动附带文件。

## 构建与卸载

在 Windows x64 使用 PowerShell 7 运行 `./packaging/Build.ps1`，首次构建会下载并验证 Node.js 发行包。依赖的 Playwright Core 和 Node.js 的许可分别随 vendor 和安装包 runtime 目录保留。详见 [操作指南](操作指南.md)。

退出托盘助手和 Photoshop 后，进入「Windows 设置 → 应用 → 已安装的应用 → PS Bridge → 卸载」。默认勾选「保留本机设置」。取消勾选需再次确认。交接目录、作品、任务记录、本地用量历史和浏览器登录资料都会保留。旧版安装器遗留的独立程序目录不自动删除。

桌面快捷方式指向常驻的 PS Bridge.exe。安装、卸载、主窗口及后台启动不启动 powershell.exe。部分 WinForms 界面逻辑在应用进程内使用 Windows 自动化库。旧版脚本保留在源码中。部分 Gemini 操作仍会用到 Windows PowerShell。

## 反馈

[填写问卷](https://wj.qq.com/s2/29048082/ou0c/) · [邮件反馈](mailto:2170224306@qq.com) · QQ 群 894822156 · [GitHub Issues](https://github.com/ASouthSide/PS-Bridge-Assistant/issues)

