# Lumen Comic Studio

面向**插画、漫画与 AI 漫剧人物资产**的一体化本地创作工坊。内置结构化提示词混搭器、六大人物/动作/设定位参考资产库与多图协同控制工作流，支持对接任意 OpenAI 兼容生图网关。

---

## 核心特性

1. **全题材角色资产库（内置 5,300 条精选全年龄资产 · 开箱即用）**
   - 涵盖 6 个资产子库：**写实服装（1,014）**、**动漫服装（932）**、**人物脸型（1,499）**、**姿势线稿（445 多视角）**、**深度参考（445 多视角）**、**二次元人设（965）**（已严格剔除成人/内衣/泳装/敏感内容，均采用高清云端图库直连）。
   - 支持单卡切换视角（正/斜/侧/俯/仰）、勾选批量入队、一键设为多图参考。
2. **多参考图智能协同与冲突避让**
   - 同时挂载「人脸 + 服装 + 姿势」多张参考图时，自动按上传顺序标注 `[参考图分工：图1...；图2...]`，并在含姿势线稿时锁定「`严格按照参考图姿势 `」硬前缀。
   - 混搭器自动检测当前参考图类型：挂载人脸图时自动避让「2. 脸型与神态表情」，挂载服装图时自动避让「5/6/7 服饰设定」，挂载姿势图时自动避让「11A. 动作表演」，同时保留「11B. 镜头景别与场景」供自由混搭；每个冲突组支持「强制启用 / 恢复避让」单独放行。
3. **13 维漫剧插画提示词混搭器**
   - 覆盖人设题材、脸型神态、赛璐璐/厚涂/水墨/条漫笔触、发型特征、服装廓形材质叠穿、道具、头身比与三视图设定规范、分镜特效、动作、景别及负面约束。
   - 支持自定义新增/编辑积木、单维度锁定随机混搭、收藏方案与 N 组批量并发入队。
4. **舞台审片与安全图库**
   - 支持暗房（深色）/ 美术馆（浅色）双主题、2.6× 原图放大镜、展陈模式、无限漫游图库与收藏保护（清空图库自动跳过已收藏作品）。
   - 记录实际输出像素尺寸（`actual_size`），在模型发生分辨率回退时即时提醒。

---

## 三步快速启动

1. **安装依赖**
   ```bash
   pip install -r requirements.txt
   ```
2. **启动服务**
   - **Windows 一键启动**：双击 `start.bat`（后台静默启动并自动打开浏览器 `http://127.0.0.1:8788`；关闭请双击 `stop.bat`）。
   - **命令行启动**：
     ```bash
     python server.py
     ```
     浏览器访问 `http://127.0.0.1:8788`（附加 `?demo=1` 可开启零扣费界面演示模式）。
3. **配置接口**
   - 点击右上角「未连接 · 去设置」，填入任意 OpenAI 兼容网关的 Base URL 与 API Key 即可使用（配置保存在本地 `data/config.json`，不会上传）。

---

## AI 漫剧角色一致性推荐工作流

1. 在「**资产库**」或舞台右侧「**资产速配**」中依次选中并设为参考：
   - 1 张「人物脸型」固定主角五官与发型；
   - 1 张「写实服装 / 动漫服装」固定当集服饰；
   - 1 张「姿势线稿」控制分镜站位或打斗动作。
2. 切到「**混搭**」标签页：混搭器已自动避让冲突的人脸、服装与动作积木，保留「画风笔触」「镜头景别与场景」「分镜特效」，点击「随机混搭」或「直接入队」即可稳定出图。

---

## 自定义大型本地资产库格式

在设置中将「本地资产仓库目录」指向你的本地目录（默认 `sample_assets`），目录按以下相对路径组织 JSON 索引即可自动加载：

- 写实服装：`data/costume-zh.json`
- 动漫服装：`costume-anime/data/costume-zh.json`
- 人物脸型：`portrait/data/portrait-zh.json`
- 姿势线稿（支持多视角分组）：`pose/data/pose-zh.json`
- 深度参考（支持多视角分组）：`depth/data/depth-zh.json`
- 二次元人设：`anime/data/anime-zh.json`

单条 JSON 字段可直接参考 `sample_assets/` 中的示例文件。

---

## 资产来源、版权与致谢

本工具内置的 `sample_assets/` 全年龄筛选索引参考并感谢以下开源中文整理项目与原始素材站点的公开分享：

- 中文索引与数据结构参考：[Deeyu/ai-costume-gallery-zh](https://github.com/Deeyu/ai-costume-gallery-zh)（MIT License）
- 姿势中文词条参考：[anhao/ai-pose-gallery-zh](https://github.com/anhao/ai-pose-gallery-zh)

| 子库分类 | 原始图库站点 | 原作者 |
| --- | --- | --- |
| 写实服装 | [衣装集 COSTUME-DB-01](https://ai-costume-gallery.pages.dev/) | [ギア（@giaaibusi）](https://x.com/giaaibusi) |
| 动漫服装 | [衣装集 アニメ版 COSTUME-ANIME-DB](https://ai-costume-anime-gallery.pages.dev/) | [ギア（@giaaibusi）](https://x.com/giaaibusi) |
| 人物脸型 | [AIモデル顔データベース](https://ai-portrait-gallery.pages.dev/) | [あぎ（@agi_aibusi）](https://x.com/agi_aibusi) |
| 姿势线稿 | [AI 姿势原始图库](https://ai-pose-gallery.pages.dev/) | [ギア（@giaaibusi）](https://x.com/giaaibusi) |
| 深度参考 | [POSE-DB-02 深度图库](https://ai-pose-depth-gallery.pages.dev/) | [ギア（@giaaibusi）](https://x.com/giaaibusi) |
| 二次元人设 | [キャラ組み立てDB / CharaDB](https://charadb-2fi.pages.dev/) | [たき AI（@taki_auto）](https://x.com/taki_auto) |

> **免责与许可声明**：
> - 本仓库仅包含独立前端/后端工作台代码及筛选后的全年龄索引，不托管任何第三方图片二进制文件，远端图库素材版权均归对应原作者所有；如原作者希望移除对应链接，欢迎提交 Issue，我们将第一时间配合处理。
> - 本项目独立程序代码基于 [MIT License](LICENSE) 开源。
>
> **配套工作流整合包与免费在线体检**：
> - 🌐 如需在浏览器一键排查 ComfyUI / Wan 2.2 工作流断链、帧数错位或 12G 爆显存原因，可直接使用免费在线工具：[ComfyUI-Doctor Online](https://gonewiththesakura-creator.github.io/comfyui-doctor/)（纯本地解析不上传）。
> - 📦 如需将本项目与 [ComfyUI-Wan-Action-Pro](https://github.com/gonewiththesakura-creator/ComfyUI-Wan-Action-Pro)（12G 显存 Wan 2.2 修复工作流）及《12G 显存实战调优指南》一键打包带走，可访问 [爱发电实战整合包（¥39）](https://afdian.com/item/20a7e1dcef0011f1950f525400c8052f) 或 [ComfyUI-Doctor 12G 排坑包（¥9.90 起）](https://afdian.com/item/5099d848ef1c11f1931d525400c8052f) 支持项目维护。

