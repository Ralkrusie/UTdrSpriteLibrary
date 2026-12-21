# UTdrSpriteLibrary

UT／DR 精灵素材管理与导出。

An unofficial local tool for browsing, organizing and exporting UNDERTALE and DELTARUNE sprites.

## 下载与使用

[下载最新版本](https://github.com/Ralkrusie/UTdrSpriteLibrary/releases/latest)，打开应用右上角的「使用说明」了解操作。

| 平台 | 启动方式与功能 |
| --- | --- |
| Windows x64 | 解压 ZIP，运行 `SpriteLibrary.exe`。支持从游戏制作素材包、浏览、收藏、预览、批量导出和拖拽。 |
| macOS Apple Silicon／Intel | 解压对应 ZIP，打开 `.app`。支持导入 ZIP 素材包和桌面导出功能。 |
| Linux x64 | 解压 tar.gz，运行 `SpriteLibrary`。支持导入 ZIP 素材包和桌面导出功能。 |
| Android 9+ | 安装 APK，导入 ZIP 素材包；支持浏览、收藏、预览、PNG／GIF／APNG 保存和分享。需较新的 Android System WebView。 |

Windows 和安卓已通过用户验收。macOS／Linux 采用原生构建和自动检查，尚未人工实机验证，macOS 尚未公证。

Windows 在「管理素材包」中选择「从游戏制作素材包」。UT／DR 选择游戏目录，其它 GameMaker 项目选择「其它（直接提供.win文件）」，直接打开单个 `.win` 文件。程序只读游戏数据，支持范围取决于提取器。

桌面导出支持 PNG、GIF、APNG、透明 MOV。素材包独立导入，游戏素材版权归原权利人。

桌面版可在「结果导出路径」→「常用目录」保存多个文件夹，名称可留空。比如把剪辑项目的素材文件夹命名为「视频剪辑」，拖出素材前在详情页的「导出到」里选中它。手动导出和拖拽共用所选目录，重启后保留选择。移除常用目录只会删除列表中的记录。

在多帧详情中选择「全部帧」，点任一帧就会暂停在该帧。桌面版的单帧、动画和「全部帧」都按所选缩放倍率显示，选择 1× 查看原始大小。「全部帧」按可用宽度自动换行，也可以手动调节每行帧数。超出预览区的部分可滚动查看。手机版预览自动适应屏幕。

在「素材浏览」开启「游戏原速推荐」后，打开精灵时会自动选中第一档推荐速度。详情会显示推荐数量，速度菜单将推荐档按帧率从低到高标黄置顶，仍可手动改速。没有推荐时沿用上次手动设置的速度。批量导出不受影响。

推荐来自 DR 原版第 1–5 章中用过的固定帧率。来源匹配的好人汉化版中，同章相同变体也可参考原版速度。自制包无需重做。选择章节可只看该章的推荐。部分速度只用于一段动作。

搜索框中输入 `spr walk -left` 可查找名称同时含 `spr` 和 `walk`、不含 `left` 的精灵。「更多筛选」可限定原始宽高和帧数，排序可选名称、面积或帧数。

Windows 数据位于程序旁的 `data`，macOS／Linux 位于系统用户数据目录。升级 Windows 时保留原 `data`；安卓覆盖安装保留应用数据，卸载或清除数据会移除本机素材与设置。请保留原始素材包 ZIP。

## 命令行与开发

桌面版提供 `utdr` 命令行（Windows 为 `utdr.cmd`）：

```sh
utdr --help
utdr packages list --json
utdr schema --json
```

[CLI 与 AI 调用](docs/CLI.md) · [构建说明](docs/BUILD.md) · [功能约定](docs/REQUIREMENTS.md) · [素材包格式](docs/PACKAGE_FORMAT.md)

## 相关链接

- [UTdr 原版素材包](https://wwaya.lanzouv.com/b01euw4aoh) · 密码：`jarona`
- [联系作者（b站）](https://space.bilibili.com/571877935)
- [支持作者（爱发电）](https://afdian.com/a/ralkrusie)

## 许可

原创代码采用 [GPL-3.0-or-later](LICENSE)。[第三方软件](THIRD_PARTY_NOTICES.md)保留各自许可；[游戏衍生界面资源](ASSET_NOTICE.md)及导出的游戏素材不在代码授权范围内。

非官方项目，与 Toby Fox、Fangamer 无隶属或背书关系。
