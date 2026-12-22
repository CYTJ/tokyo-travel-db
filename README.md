# 东京及周边旅行资料库 · Tokyo & Around Travel Atlas

收录东京都（23区、多摩、伊豆诸岛、小笠原诸岛）及周边一日游共 **2,292 处** 经核实的旅行地点，覆盖 **14 个一级主题、69 个二级分类、368 个三级类型（已覆盖 367 类，99.7%）** 与 **382 个旅行片区**。

- **在线检索网页**：https://cytj.github.io/tokyo-travel-db/
- **最新 Excel 下载**：网页右上角「下载 Excel」按钮（每次提交自动重建，无需手动维护二进制表格）

## 仓库结构

```text
tokyo-travel-db/
├── schema/                 # 分类、片区、标签与百货核对字典
│   ├── categories.csv      # 14 主题 / 69 二级 / 368 三级分类
│   ├── areas.csv           # 382 个旅行片区（J* 东京都 / R* 周边一日游）
│   ├── tags.yaml           # 33 个标签维度定义
│   └── dept_stores.csv     # 东京都百货店协会名录核对
├── data/places/            # 按一级主题拆分的 14 份 YAML 源数据（唯一事实源）
│   ├── T01_城市地标与街区.yaml
│   ├── T02_历史与信仰.yaml
│   └── ...
├── scripts/
│   ├── validate.py         # 数据完整性、外键、URL 与重名校验
│   ├── build_xlsx.py       # 自动生成完整 7 表带公式与超链接的 .xlsx
│   └── build_site.py       # 编译 data.json 并打包静态检索网页到 dist/
├── web/                    # 零构建依赖静态网页源码（HTML / CSS / ES Module）
└── .github/workflows/
    └── deploy.yml          # PR 自动校验；合并 main 自动构建并发布 GitHub Pages
```

## 日常维护流程

1. 在 `data/places/` 对应主题的 YAML 文件中新增或修改地点条目（可直接点击 GitHub 网页右上角铅笔图标在线编辑）：
   - 只需填写核心字段（`id`、`name_cn`、`name_ja`、`grade`、`cat_id`、`area_id`、`highlight`、`verify`、`address` 等）；
   - `一级主题 / 二级分类 / 三级类型`、`分区 / 片区`、`Google 地图链接` 均由构建脚本按 `cat_id` 和 `area_id` 自动推导，避免冗余与不一致。
2. 提交至 `main`（或发起 PR），GitHub Actions 会自动运行 `validate.py`、`build_xlsx.py` 和 `build_site.py`，约 1 分钟后自动更新在线网页与最新 `.xlsx` 下载文件。

## 本地运行与构建

```bash
pip install pyyaml openpyxl
python3 scripts/validate.py
python3 scripts/build_xlsx.py
python3 scripts/build_site.py
python3 -m http.server 8000 --directory dist
```
