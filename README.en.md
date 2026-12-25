# PS Bridge

[简体中文](README.md)　·　**English**　｜　Windows x64　·　Photoshop CEP　·　**1.0.0.7 Stable**

Light a portrait in Photoshop, add a rim glow on a separate Screen layer, or turn objects in a finished image into layers you can move. The Photoshop panel handles the edits. The companion Windows app tracks the connection, tasks and finished images.

**[Download for Windows](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-win-x64.exe)**　·　[SHA-256](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-win-x64.exe.sha256)　·　[Release notes](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/tag/v1.0.0.7)　·　[Full guide in Chinese](操作指南.md)

## Portrait lighting in 84 seconds

[![Two lights on a portrait. Download the landscape walkthrough.](docs/media/1.0.0.7/portrait-en.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-16x9.mp4)

**[Landscape video · 16∶9](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-16x9.mp4)** · **[Portrait video · 9∶16](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Walkthrough-9x16.mp4)** · [Illustrated guide](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Guide.jpg) · [Nine posters](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Posters.zip) · [Full media kit](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Press-Kit.zip)

Follow one portrait from the connection check to a layered composition. Both videos are silent, with Chinese instructions on screen and an optional English subtitle track. The guide and posters are in Chinese. Download the [English SRT](docs/media/1.0.0.7/walkthrough.en.srt), [Chinese SRT](docs/media/1.0.0.7/walkthrough.zh-CN.srt) or [media checksums](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Media.sha256).

| 00:05 | 00:13 | 00:20 | 00:42 | 00:57 | 01:11 |
| --- | --- | --- | --- | --- | --- |
| Connect | Pick inputs | Set up two lights | Brush the glow | Separate the stars | Compare |

<details>
<summary>Preview all nine posters and see the lighting settings</summary>

[![Nine step-by-step posters. Download the full-sized PNGs.](docs/media/1.0.0.7/nine.jpg)](https://github.com/ASouthSide/PS-Bridge-Assistant/releases/download/v1.0.0.7/PS-Bridge-1.0.0.7-Posters.zip)

| Position | Color | Shape and modifier | Brightness | Size | Height | Rotation |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Upper left | `#36A1FF` | Octagon, softbox | 126 | 43 | 48 | 32° |
| Right | `#FF6824` | Strip, softbox | 115 | 36 | 45 | 338° |

For the rim glow, choose wide diffusion, intensity 80, radius 67 and direction 312°. The demonstration uses a synthetic portrait, a transparent star image and sample connection data in an isolated environment. Lighting, glow and outline detection use the local code in this release. The separation example starts with a finished image.

</details>

## Your first edit

The interface uses Chinese. The labels below match what you will see in the panel.

1. **Install the app and panel.** Save your work and close Photoshop. When upgrading, quit the assistant from the system tray and keep your existing installation and exchange folders. A new installation defaults to `D:\Program Files\PS Bridge` and its `Exchange` subfolder. Both paths are configurable.
2. **Check the connection.** Start the assistant and Photoshop. Open **Window → Extensions (Legacy) → PS Bridge**. In **连接** (Connection), click **检测连接** (Check connection). If the panel is waiting, check that both apps point to the same exchange folder.
3. **Place a light.** Select an RGB photo layer. Open **生成 → 图层调整 → 3D 自主打光** (Generate → Layer adjustments → 3D lighting). Drag a light, switch between **原图** (Original) and **效果** (Preview), then click **应用打光** (Apply lighting). Toggle the new layer in Photoshop to compare.
4. **Add rim light.** Select your subject or use a layer with transparency. Open **人物辉光** (Subject glow). Set the color, radius and direction. Brush light in or out, then click **确认生成辉光图层** (Create glow layer). Adjust the separate Screen layer's opacity in Photoshop.

Both lighting tools run locally. Lighting estimates surface relief from image brightness and supports up to eight lights on RGB images up to 40 megapixels. Subject glow supports images up to 25 megapixels. Avoid editing the source pixels while a preview is open.

## Photo workflows

| Goal | Workflow |
| --- | --- |
| Pick inputs | Combine a prompt, current layer, selection and local reference images. Review the inputs before submitting. Set each image's influence separately. Zero skips that reference. |
| Refine a prompt | Choose a preset, identify a character or revise the prompt in a conversation. Reuse the result for one task or a batch. |
| Match position and color | Try subject alignment, then mark two pairs of matching points if the poses differ. Preview color matching locally and apply clipped Curves. |
| Edit the result | Choose a pixel layer or a Smart Object, with optional masks and clipped color correction. Revisit results in **待置入** (Pending placement). |
| Separate objects | Refine candidate masks with the brush, erase, merge or rename objects, then place them as movable layers. Complex backgrounds may need manual cleanup. Hidden pixels cannot be recovered from the flattened image alone. |

## What's new in 1.0.0.7

- **Lighting** now interpolates surface data for smoother large-image output. Editing a parameter switches from the original to the preview. Cancel is available during rendering until Photoshop starts placing the layer.
- **Subject glow** lets you paint more light in full-image mode. Cancelling during the last layer check now prevents placement.
- **Object separation** ignores clicks in the margins. It also preserves thin diagonals and includes the last row and column when drawing against an edge.
- **Desktop and installer** scale portrait thumbnails correctly at 150% display scaling and check for locked files before replacing or relocating an installation.

## Requirements, privacy and cost

- The target environment is Windows x64, .NET Framework 4.8, Windows PowerShell 5.1, and Photoshop 23.x–27.x with CEP 11 or 12. This release passed 31 checks in Photoshop 27.6.0, including eight-light rendering, glow from a selection and layer placement. Menu names vary by version.
- The installer has no commercial code signature. It enables `PlayerDebugMode` for CSXS.11 and CSXS.12 for the current user. This allows other unsigned extensions to load in those runtimes. Install extensions only from trusted sources.
- For online generation, configure a provider in **API 设置** or use a supported client. Check the inputs before sending. Third-party services may charge for use. AI color matching sends two thumbnails only after confirmation. Quit the regular Gemini app from the tray before using background mode. Check the original conversation before retrying a timeout.
- API settings are protected by Windows DPAPI for the current user. Use encrypted export and import under **主页设置** to migrate them. Usage history, preferences and exchange files stay on your computer. Usage reminders do not prevent requests.
- To uninstall, quit Photoshop and the assistant, then go to **Windows Settings → Apps → Installed apps**. You can keep local settings. Artwork and job records remain in the exchange folder. Changing that folder does not move old files.

## Development and feedback

On Windows, run `./packaging/Build.ps1`. The build downloads and verifies the bundled Node.js runtime or accepts a local archive via `-NodeZip`. Playwright Core and Node.js licenses are included in the vendor and runtime directories.

[Photo effects (Chinese)](docs/photo-effects.md)　·　[Verification scope (Chinese)](docs/independent-development.md)　·　[All releases](https://github.com/ASouthSide/PS-Bridge-Assistant/releases)　·　[Earlier changelog (Chinese)](https://github.com/ASouthSide/PS-Bridge-Assistant/blob/v1.0.0.7beta/README.md)

Created by **南城pp**　·　[Feedback form](https://wj.qq.com/s2/29048082/ou0c/)　·　[Email](mailto:2170224306@qq.com)　·　QQ group 894822156　·　[Open an issue](https://github.com/ASouthSide/PS-Bridge-Assistant/issues)
