# 武将模块

新建 ES Module 扩展包选择「模块化分文件」时使用下面的武将布局。已有包先按入口和实际定义定位文件，保留原来的分层、命名和注册方式。在原有包里增加武将也沿用原结构。

## 确认与选型

在原确认清单中说明文件结构，按原流程核对玩法。确认后再写文件。先看本机加载器和一处可用参考。官方源码中可查 `src/character/standard/index.js` 或 `character/standard/index.js`，扩展可参考同类包的入口。发行版可能已合并文件，按目标版本决定引擎导入路径、注册时机和牌包启用方式。已有证据足够就复用。

## 文件分工

- `character/character.js` 默认导出武将表 `characters`，每名武将列出自身技能 ID、属性和立绘等。
- `character/skill.js` 默认导出技能表 `skills`。在使用引擎对象的模块内导入所需对象，入口的局部变量不会跨文件共享。
- `character/translate.js` 默认导出翻译表 `translates`，包含武将名、技能名和技能说明。需要台词、简介时按需添加同目录的 `voices.js`、`intro.js` 并在汇总文件接入。
- `character/index.js` 汇总以上三张表。下例适用于引擎支持 `game.import("character", ...)` 且使用 `noname` 模块别名的版本。包 ID 要换成本包唯一 ID。

```js
import { game } from "noname"
import character from "./character.js"
import skill from "./skill.js"
import translate from "./translate.js"

game.import("character", () => ({
  name: "pack_id", character, skill, translate
}))
```

- `extension.js` 是扩展入口，按本机规范导出扩展类型和扩展对象。上例可由入口静态导入 `./character/index.js`，或经 `main/precontent.js` 导入 `../character/index.js`。按引擎需要设置对应的 `<包ID>_character_config` 显示名。确认启用扩展时武将包能被选用。若本机通过入口的 `package` 注册，就从汇总模块导出三张表供入口引用。两套方式只用一种，避免重复注册。
- `info.json` 的名称与文件夹、入口一致，元数据按表单填写。素材路径仍以扩展包为基准。

## 交付

1. 新文件用 `noname_write_extension` 提交。每次沿用同一任务 ID、文件夹和写入方式，`code` 填该文件的完整源码，`file` 填包内相对路径。按武将、技能、翻译、汇总、必要的附属模块、入口的顺序交付。最后随入口传 `infoJson`。武将、技能和翻译表使用静态对象，名称和对应的 `_info` 相邻。工具自动为可定位的定义建立索引，保留返回的标记，后续编辑只改归属文件。
2. 自动模式在写入新入口前检查包内静态导入。失败时核对已写入的文件，只补齐或修正有问题的部分再重试。手动模式按相对路径交付每个文件的完整内容与元数据，不写源码到游戏目录。
3. 对照导入与导出、武将引用的技能 ID、翻译键和注册结果。静态导入可达不等于武将已经可选。发现引用缺失或重复时先修复。全部文件按约定交付后，再一次性登记本轮实现的技能。
