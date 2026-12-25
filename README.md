# PS Bridge

**简体中文**　·　[English](README.en.md)　｜　Windows x64　·　Photoshop CEP　·　**1.0.0.7 正式版**

把 Photoshop 里的照片、选区和提示词交给同一个面板处理。拖动灯点为人像补光，用独立的滤色层勾出轮廓，或把成图中的对象拆成可以单独移动的图层。桌面助手负责连接、任务进度和成图回看。

**[下载 Windows 安装包](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-win-x64.exe)**　·　[SHA-256](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-win-x64.exe.sha256)　·　[版本说明](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.7)　·　[使用指南](操作指南.md)

## 84 秒看懂人像布光

[![PS Bridge 双灯人像演示，点击下载横屏视频](docs/media/1.0.0.7/portrait-zh.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-16x9.mp4)

**[横屏视频 · 16∶9](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-16x9.mp4)**　·　**[竖屏视频 · 9∶16](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-9x16.mp4)**　·　[图文长图](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Guide.jpg)　·　[九张竖版海报](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Posters.zip)　·　[完整宣传套件](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Press-Kit.zip)

从一张照片开始，跟着演示完成连接、布光和分层。两版视频均为无声演示，画面内有中文步骤，播放器可选英文字幕。另附 [中文 SRT](docs/media/1.0.0.7/walkthrough.zh-CN.srt)、[English SRT](docs/media/1.0.0.7/walkthrough.en.srt) 和 [文件校验值](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Media.sha256)。

| 00:05 | 00:13 | 00:20 | 00:42 | 00:57 | 01:11 |
| --- | --- | --- | --- | --- | --- |
| 检测连接 | 选择素材 | 冷暖双灯 | 辉光与画笔 | 拆分星芒 | 前后对比 |

<details>
<summary>查看九图预览与示例参数</summary>

[![九张竖版图解，点击下载原尺寸 PNG](docs/media/1.0.0.7/nine.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Posters.zip)

| 灯位 | 颜色 | 形状与附件 | 亮度 | 大小 | 高度 | 旋转 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 左上 | `#36A1FF` | 八角形、柔光箱 | 126 | 43 | 48 | 32° |
| 右侧 | `#FF6824` | 条形、柔光箱 | 115 | 36 | 45 | 338° |

人物辉光用「宽柔漫射」，强度 80，半径 67，方向 312°。示范使用合成人像、透明星芒和隔离环境中的示例连接状态。打光、辉光与轮廓检测使用本版本地算法。星芒示例从已有成图开始。

</details>

## 第一次使用

1. **安装两端。** 保存工作并关闭 Photoshop。升级时从托盘退出旧助手，运行安装包，保留原程序位置和交接目录。新安装默认使用 `D:\Program Files\PS Bridge` 和其中的 `Exchange` 子目录，可自行更改。
2. **检查连接。** 启动桌面助手和 Photoshop，打开「窗口 → 扩展功能（旧版）→ PS Bridge」。在「连接」页点击「检测连接」。若显示等待连接，检查两端是否使用相同的交接目录。
3. **试一次本地打光。** 选择 RGB 照片图层，打开「生成 → 图层调整 → 3D 自主打光」。拖动灯点，切换「原图」和「效果」，再点「应用打光」。在图层面板中切换新图层的可见性，检查效果。
4. **给人物加轮廓光。** 建立人物选区或选择带透明度的人物图层。打开「人物辉光」，调整颜色、半径和光向，必要时用画笔加光或减光。点击「确认生成辉光图层」，可单独调节滤色层的不透明度。

以上两种光效在本机计算。打光根据照片明暗估算表面，最多 8 盏灯，限 4000 万像素以内的 RGB 图像。人物辉光上限为 2500 万像素。预览期间请避免直接修改目标图层的像素。

## 照片工作流

| 需要做什么 | 用哪个功能 |
| --- | --- |
| 指定生成素材 | 从提示词、当前图层、选区和本地参考图中自由组合，提交前逐项检查。每张参考图可以单独设定影响强度，0 表示跳过。 |
| 调整提示词 | 选择预设、识别角色或通过多轮对话改词，把结果回填到单次或批量任务。 |
| 对齐人物和颜色 | 先试主体对齐，姿态差异较大时手动指定两组对应点。追色可先本地预览，确认后生成剪贴曲线。 |
| 再编辑成图 | 选择普通像素层或智能对象，按需启用蒙版和剪贴校色。在「待置入」中回看成图。 |
| 拆开新增元素 | 预览候选区域，补选、擦除、合并或命名。确认后生成可单独移动的图层。复杂背景需要手动精修，遮挡部分不能从成图直接恢复。 |

## 1.0.0.7 更新

- **打光**　大图过渡更平滑。查看原图时调参会返回效果预览，渲染期间可以取消，开始写入 Photoshop 后请等待完成。
- **辉光**　全图模式可以继续用画笔加光。修复在最后一次图层校验时取消仍会置入的问题。
- **分层**　点击画布留白不再误选。改善相邻对象分割时丢失细斜线、手绘轮廓漏掉右侧和底部像素的问题。
- **助手和安装器**　修复 150% 缩放时竖图时间戳被截断的问题。覆盖或迁移安装前先检查占用，尽早提醒关闭相关程序。

## 环境、数据和费用

- 支持目标为 Windows x64、.NET Framework 4.8、Windows PowerShell 5.1 和提供 CEP 11/12 的 Photoshop 23.x–27.x。本轮在 Photoshop 27.6.0 上通过了 31 项检查，包括八灯打光、选区辉光和图层置入。不同版本菜单可能不同。
- 安装包未进行商业代码签名。安装器会为当前用户启用 CSXS.11 和 CSXS.12 的 `PlayerDebugMode`，同一运行时也可加载其他未签名扩展，请只安装可信扩展。
- 需要联网生成时，在助手的「API 设置」配置供应商或连接受支持的客户端。先核对提交内容，外部服务可能收费。AI 追色需确认后才向所选服务发送两张缩略图。使用 Gemini App 静默渠道前请从托盘退出普通客户端，超时后先检查原会话。
- API 配置由当前 Windows 用户的 DPAPI 保护。跨设备迁移请使用「主页设置」的加密导出和导入。用量记录、偏好和交接文件保存在本机，额度提醒不阻止调用。
- 关闭 Photoshop 和助手后，可从「Windows 设置 → 应用 → 已安装的应用」卸载，选择是否保留本机设置。交接目录、作品和任务记录会保留。切换交接目录不会自动迁移旧文件。

## 开发与反馈

在 Windows 中运行 `./packaging/Build.ps1` 构建。脚本会下载并校验打包使用的 Node.js 运行时，也可用 `-NodeZip` 提供本地发行包。Playwright Core 和 Node.js 的许可分别保留在 vendor 和 runtime 目录中。

[照片效果](docs/photo-effects.md)　·　[验证范围](docs/independent-development.md)　·　[历史版本](https://github.com/ASouthSide/PS-Bridge-Assistant/releases)　·　[旧版更新记录](https://github.com/ASouthSide/PS-Bridge-Assistant/blob/v1.0.0.7beta/README.md)

制作人 **南城pp**　·　[反馈问卷](https://wj.qq.com/s2/29048082/ou0c/)　·　[邮件反馈](mailto:2170224306@qq.com)　·　QQ 群 894822156　·　[提交问题](https://github.com/ASouthSide/PS-Bridge-Assistant/issues)
