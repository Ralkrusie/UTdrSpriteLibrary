# UTdrSpriteLibrary 素材包格式 v1

Windows 版按需读取 ZIP，不解压整库。包中只有 `manifest.json`、`catalog.json` 和 `images/**/*.png`；目录条目不需要写入 ZIP。

`manifest.json`：

```json
{
  "format": "UTdrSpriteLibrary",
  "schema": 1,
  "game": "UT",
  "name": "我的 UNDERTALE 素材",
  "version": "",
  "language": "",
  "sources": [{"file": "Undertale/data.win", "sha256": "64 位小写十六进制摘要"}]
}
```

版本及语言／补丁说明由用户填写，空字符串代表未标注。`extractor` 可记录 UTMT 与提取脚本摘要。`game` 可为 `UT`、`DR` 或 `GM`。UT／DR 的来源记录所属目录名和文件名，直接选择其它 GameMaker 项目的单个 `.win` 文件时使用 `GM`，来源只记录文件名和摘要。旧版应用只识别 UT／DR 包。

`catalog.json` 保留现有提取器的 schema 1 结构：`items` 按 kind/name 分组，各组有 `variants`。精灵变体具有 `id`、`name`、`chapters`、`width`、`height`、`speed`、`speed_type` 和 `frames`。UT 和 GM 的章节列表为空，DR 为实际输入章节。帧中的 `image` 指向包内 PNG，`width`/`height` 为原始尺寸；缺失纹理仍记录 missing/error，不伪造图像。

变体 ID 为资源元数据与解码像素信息的 SHA-256。同一 DR 包内相同变体合并章节，不同变体保留。包 ID 是按 ZIP 成员名排序，对每项「成员名＋零字节＋成员内容 SHA-256」计算 SHA-256，忽略 ZIP 压缩参数、成员顺序和时间戳。运行时条目键为 `包ID:变体ID`。包内游戏、版本、来源或图像改变会改变包 ID；本地编辑名称、版本和语言说明只写个人设置，不改变身份或收藏；导出 ZIP 时将有效信息写入新包 manifest，重导入这个新包时会按新内容生成独立包 ID。

「游戏原速推荐」使用程序内置的 `dr-game-fps.v1.json`，不向 ZIP 添加速度数据。当前表来自 DR `steam-24484059/original` 第 1–5 章。程序按 `sources` 中的 `chapterN_windows/data.win` 和 SHA-256 确认章节，再按完整变体 ID 查询。全部章节取匹配章节的并集，指定章节时只查该章。重复来源、摘要不符或缺失的章节跳过。旧包省略 `sources` 时按空列表处理，显式提供时仍须通过格式校验。

每章的 `sha256` 对应原版，`zhSha256` 对应已核对的好人汉化版。两版同章共有的变体使用同一组原版速度。仅在原版该章出现的变体标为 `originalOnly`，汉化版不使用。汉化版的推荐仅供参考，未单独核实汉化脚本的时序。包名、提取日期和补丁说明不参与判断。

没有改动包信息时，导出 ZIP 保留原 `manifest.json` 的字节，避免仅因 JSON 排版变化而生成新的包 ID。桌面接口与命令行返回的 `sprite_counts` 按精灵变体统计，不写入 ZIP。至少一帧且每帧均有位图计入 `complete`，仅部分帧有位图计入 `partial`，零帧或全部帧均无位图计入 `no_bitmap`。非精灵资源不计入这三项。

导入先复制到管理目录中的临时文件，检查格式、路径、重复成员、CRC、索引引用及 PNG 尺寸，再原子改名为 `包ID.zip`。路径穿越、加密条目、不支持的格式或缺少索引引用的 PNG 会拒绝入库。验证可取消。限制为 250,000 个成员、8 GiB 总解压大小、64 MiB 目录 JSON、其余单成员 16 MiB。

个人数据存于 `data/personal/settings.sqlite3`：收藏、用户预设、显示名称、版本及语言说明、上次选择、保存位置。SQLite 事务避免多个实例保存设置时覆盖其他键。收藏不跨包关联；删除后重新导入相同包可恢复原收藏。

导出按 `显示名称_包ID前缀/normal/时间_任务ID/` 分类，拖拽按同一分类的 `drag/` 下独立 `drag-*` 目录保存。`manifest.json` 记录包身份、来源、原条目、章节和参数。原图导出逐字节复制 ZIP 内 PNG；每次输出独立副本，不覆盖旧结果。删除素材包仅删除管理目录内该 ZIP，不删除原始导入文件、个人设置或导出。
