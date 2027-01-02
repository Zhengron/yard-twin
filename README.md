<div align="center">

# 数智物流 · Yard Twin

**基于 React Three Fiber、TypeScript 与 SQLite 的浏览器端 3D 物流园区数字孪生与仓储作业系统**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.13-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0b111b)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-R3F%20%2B%20drei-000000?logo=three.js&logoColor=white)](https://docs.pmnd.rs/react-three-fiber/)
[![Fastify](https://img.shields.io/badge/Fastify-SQLite%20WAL-000000?logo=fastify&logoColor=white)](https://fastify.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ed3c6.svg)](LICENSE)

[实机画廊](#实机截图画廊) · [核心亮点](#核心亮点) · [空间编码规范](#七段式空间编码) · [项目架构](#技术栈与项目结构) · [快速开始](#快速开始) · [许可说明](#第三方素材与许可说明)

</div>

<p align="center">
  <img src="docs/showcase/overview.png" alt="数智物流 Yard Twin — 成品仓 3D 全景与库存总览" width="100%" />
</p>

在浏览器中实时俯瞰物流园区与多层重型货架，按七段式空间编码一键飞抵任意仓库、库区、巷道与货位，并完成真实持久化到 SQLite 的**入库推荐、先进先出（FIFO）拣货、原子化移库**与**叉车月台取/置货动画**。

---

## 实机截图画廊

### 园区鸟瞰与仓内全景

| 临港示例园区全景（`P01`） | 货位精准寻址与容量/尺寸调节 |
| :---: | :---: |
| ![临港示例园区全景](docs/showcase/campus-park.png) | ![货位精准寻址与尺寸调节](docs/showcase/bin-focus.png) |
| 双仓外立面、环场道路、大门、月台护角与在途车辆一览 | 定位 `P01-WH01-A-01-02-02-2`，展示容量条、物料档案与 7 级尺寸面板 |

### 近景细节与仓储单据流转

| 货位级近景特写 | FIFO 出库拣货与单据卡片 |
| :---: | :---: |
| ![货位级近景特写](docs/showcase/bin-closeup.png) | ![FIFO 出库拣货流程](docs/showcase/pick-flow.png) |
| 货位线框高亮、堆叠纸箱与封箱胶带、蓝立柱/橙横梁与护脚清晰可见 | 自动按 `inboundAt` 先进先出分配，3D 序号标牌与彩色单据状态胶囊同步联动 |

### 单据驱动的叉车月台取货实景

<p align="center">
  <img src="docs/showcase/forklift-dock.png" alt="叉车月台取货作业实景" width="100%" />
</p>

> 已预约单据可调度靠台叉车按「待命 → 驶向货位 → 抬叉 → 取货/置货 → 返回月台」真实路线执行，动画结束后整单落库确认，中途取消自动回滚不写库存。

---

## 核心亮点

- **工业级 3D 拟真场景与毛玻璃 HUD**
  - 内置纯程序化 `<Environment>` + `<Lightformer>` 工业顶灯 IBL 与 `ACESFilmicToneMapping`，为金属货架、叉车与地坪提供自然高光反射，零外部 HDR 依赖。
  - 纯 Canvas 程序化环氧混凝土地坪（含伸缩缝）、园区沥青地面、月台边缘黄黑斜纹警示线、建筑剖切围墙与钢柱、月台装卸板及防撞护角。
  - 悬浮式毛玻璃 HUD 控制条、实时仓内占用率进度条、空间导航占用计数胶囊与彩色状态筛选图例。
- **七段式空间编码与 7 级平滑飞镜**
  - 支持园区、仓库、库区、巷道、货架、层、货位 7 级视角一键缩放与无级滚轮漫游（1.2 米近景至园区全景）。
  - 支持全码、前缀（仓库/货架）或物料中英文模糊搜索，镜头平滑缓动飞抵目标并高亮。
- **真实持久化的仓储业务闭环**
  - 基于 Fastify + Node 原生 `node:sqlite`（WAL 模式），全部库存与单据变更在事务内完成，刷新或重启服务数据不丢失。
  - 支持整单推荐上架（优先补同 SKU 最小编号，其次首选库区低层空位）、FIFO 出库分配、两端原子移库以及空间尺寸持久化调节。
- **高性能按需渲染与完整验收**
  - 上千货位与纸箱采用 `InstancedMesh` 批量绘制（禁用视锥裁剪防止近景消失），配合 `frameloop="demand"` 与 `@react-three/drei` 的 `AdaptiveDpr` 兼顾流畅度与画质。
  - 覆盖领域规则单元测试、API 集成测试、三包 TypeScript 类型检查与真实浏览器端到端冒烟测试。

---

## 七段式空间编码

全码格式示例：`P01-WH01-A-03-05-02-1`

| 段位 | 示例 | 含义 | 说明 |
| :--- | :--- | :--- | :--- |
| 1 | `P01` | 园区 | 临港示例园区 |
| 2 | `WH01` | 仓库 | `WH01` 成品仓（1,008 货位）/ `WH02` 原料仓（800 货位） |
| 3 | `A` | 库区 | 成品仓 `A`/`B` 区，原料仓 `R` 区 |
| 4 | `03` | 巷道 | 两位数字编号 |
| 5 | `05` | 货架 | 两位数字编号（前五段定位到单组货架） |
| 6 | `02` | 层 | 两位数字层号 |
| 7 | `1` | 深度 | 仅允许 `1` 或 `2`（双深位） |

---

## 技术栈与项目结构

| 目录 | 技术栈 | 职责 |
| :--- | :--- | :--- |
| `packages/domain` | TypeScript | 纯领域规则（零 Three.js 依赖）：编码解析、检索、上架、FIFO 出库、移库、尺寸约束、叉车路径规划 |
| `apps/api` | Fastify + `node:sqlite` | 本机 REST API（`127.0.0.1:8787`）、事务持久化与种子数据校验 |
| `apps/web` | Vite + React 19 + R3F / drei | 3D 园区与仓内场景、程序化纹理、叉车动画、毛玻璃 HUD 与作业面板 |
| `seed/campus.json` | JSON | 园区规格配置，启动时自动展开 1,808 个货位（542 有货、8 锁定） |
| `scripts/` | Node.js + Puppeteer | 一键联调启动（`dev.mjs`）与本机浏览器端到端冒烟脚本（`browser-smoke.mjs`） |

<details>
<summary>查看本机 REST API 端点一览</summary>

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | 服务健康检查 |
| `GET` | `/api/snapshot` | 获取园区几何、实时库存、单据、拣货标记与 KPI 快照 |
| `GET` | `/api/search?q=...` | 按全码、前缀或物料名称/编号检索 |
| `GET` / `POST` | `/api/scale` | 查询当前层级尺寸范围指南 / 持久化应用新尺寸 |
| `POST` | `/api/orders/inbound` | 创建入库单并推荐货位 |
| `POST` | `/api/orders/outbound` | 创建出库单并按 FIFO 分配拣货位 |
| `POST` | `/api/orders/move` | 创建移库单并双向预约 |
| `POST` | `/api/orders/:id/confirm` | 确认单据并写入库存 |
| `POST` | `/api/orders/:id/cancel` | 取消单据并释放预约货位与月台 |
| `POST` | `/api/vehicles/:code/status` | 切换车辆状态（在途 / 靠台 / 离开） |

</details>

---

## 快速开始

环境要求：**Node.js 22.13+**（后端直接使用内置 `node:sqlite`）。

```bash
git clone https://github.com/Zhengron/yard-twin.git
cd yard-twin
npm install
npm run dev
```

启动后访问：<http://127.0.0.1:5173>（API 默认监听 `127.0.0.1:8787`，首次启动会自动在 `data/yard.sqlite` 初始化种子库存）。

### 常用命令与环境变量

```bash
npm test       # 运行 domain / api / web 全部 33 项单元测试
npm run build  # 三包 TypeScript 类型检查 + 前端生产构建
```

- `YARD_TWIN_PORT`：自定义 API 端口（默认 `8787`）
- `YARD_TWIN_DB`：自定义 SQLite 文件路径（默认 `data/yard.sqlite`）

---

## 第三方素材与许可说明

- 叉车、托盘、纸箱与输送线模型来源于 [NVIDIA SimReady](https://huggingface.co/datasets/nvidia/simready-assets)（CC BY 4.0），浏览器 GLB 版本参考 [simready-glb](https://huggingface.co/datasets/codepawl/simready-glb)。
- 月台木箱/托盘点缀兼容 [Polyfork](https://polyfork.dev/) 模型（`timber-crate-ba0739.glb`、`freight-crate-and-sack-f49cbb.glb`、`material-pallet-6af263.glb`）。遵循其[许可说明](https://polyfork.dev/licensing)（可商用，禁止公开仓库再分发原始素材包），本仓库不包含这些 `.glb` 文件；缺失时主场景与全部仓储功能自动静默降级正常运行，如需显示装饰点缀可自行从官网下载放入 `apps/web/public/polyfork/`。
- 本项目源码采用 [MIT License](LICENSE) 开源。
