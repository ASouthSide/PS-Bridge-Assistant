# PS 桥接助手

![PS 桥接助手](panel/panel-icon.png)

由南城pp制作的 Windows 桌面助手与 Photoshop CEP 插件。支持多渠道出图、提示词回填、选区重绘、自动校色和置入、成图回看及独立图层拆分。

## 宣传片

[![点击观看 PS 桥接助手宣传片](docs/promo-cover.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo.mp4)

33 秒，1080p。快速了解安装引导、Photoshop 连接、成图预览和自定义排序。[观看配乐版](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo.mp4) · [下载无声版](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.1/PS-Bridge-Promo-Silent.mp4)

## 1.0.0.2 更新

- 托盘菜单可打开助手、交接目录和反馈问卷，也可在当前任务完成后重启或退出。Photoshop 插件弹窗可点击遮罩关闭，处理中会保留弹窗。
- 提示词、图层、选区和本地参考图支持任意组合提交。角色写词和半合成写词只提交角色名及当前图层，结果自动回填。
- 生成后自动置入 Photoshop，保留蒙版、原图和校色后预览。可回看、定位或重新置入，也支持按总大小清理成图缓存。
- 新增 RunningHub 图像服务和 Gemini 8K 放大。图层调整中可以查看黑白差异蒙版，并将成图新增元素生成为独立图层。

## 1.0.0.1 更新

桌面与开始菜单快捷方式的悬停说明统一为「打开 PS 桥接助手」。

## 1.0.0.0 更新

修复桌面助手左上角图标花屏。主页设置可显示、隐藏或移动额度区。侧边导航支持完整排序，反馈与帮助、制作人和 GitHub 项目三项常驻。原有排序会自动补齐新增项。

## 安装与使用

1. 在 [Releases](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/latest) 下载 Windows x64 安装程序与 SHA256 校验文件，核对哈希。程序未进行商业代码签名。
2. 保存 Photoshop 文档，关闭旧版助手或在重新登录 Windows 后运行安装程序。安装会为当前用户添加桌面和开始菜单快捷方式、独立 Node.js 运行时及 CEP 插件，并将 CSXS.11 和 CSXS.12 的 PlayerDebugMode 设为 1。该设置允许加载同一运行时的其他未签名扩展，请只使用可信扩展。
3. 启动助手，可跳过教程，也可在侧边栏重新查看。重启 Photoshop，在「窗口 → 扩展功能（旧版）」打开面板，核对两端交接目录。新安装默认使用文档目录下的 PS Bridge Exchange。
4. 在「API 设置」配置供应商。在插件选择素材及出图服务，确认上传内容后生成并自动置入。可从「待置入」回看成图。外部服务可能计费。

## 兼容范围

目标为 Windows x64 上提供 CEP 11 或 12 的 Photoshop 23.x 至 27.x（2022–2026），需要 Windows PowerShell 5.1 和 .NET Framework 4.8。不同版本的菜单、扩展加载和部分 JSX 命令可能有差异。未逐版本做真机验证。网页自动化依赖网站页面结构和本人登录状态。

## 额度与数据

「API 设置 → 额度与用量」可设置每个服务的本机月调用次数和累计总次数。0 表示不限制，统计成功调用，不拦截请求。已支持的余额查询约每五分钟更新，双端可手动刷新。平台只返回余额时不反推历史充值总额。New API 兼容查询只在指定服务或手动勾选后向服务同域请求。网络异常时保留上次结果及时间。

密钥、用量、浏览器登录和面板偏好存储在本机。密钥文件按当前 Windows 用户权限保存，并未加密。交接目录包含原图、提示词、任务和日志，切勿公开或作为仓库上传。生成或优化会把所选素材发给相应服务，使用前请确认有权处理这些素材。反馈不会自动附带文件。

## 构建与卸载

在 Windows x64 使用 PowerShell 7 运行 `./packaging/Build.ps1`，首次构建会下载并验证 Node.js 发行包。依赖的 Playwright Core 和 Node.js 的许可分别随 vendor 和安装包 runtime 目录保留。详见 [操作指南](操作指南.md)。

卸载面板时，在应用安装目录执行 `powershell.exe -NoProfile -File .\Install-CEP.ps1 -Uninstall`，再重启 Photoshop。退出桌面端后可移除应用目录和快捷方式。个人设置和交接文件保留。

## 反馈

[填写问卷](https://wj.qq.com/s2/29048082/ou0c/) · [邮件反馈](mailto:2170224306@qq.com) · QQ 群 894822156 · [GitHub Issues](https://github.com/ASouthSide/PS-Bridge-Assistant/issues)

