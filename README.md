# 数智物流 · Yard Twin

> 基于 React Three Fiber、TypeScript 与 SQLite 的浏览器端 **3D 物流园区数字孪生与仓储作业系统**。

在浏览器中实时俯瞰物流园区与多层货架，按七段式空间编码一键飞抵任意仓库、巷道与货位，并完成真实持久化的**入库、出库、移库**单据流转与叉车作业演示。

---

## 实机截图

### 1. 成品仓 3D 全景与库存总览（1,808 货位）
![成品仓全景](docs/showcase/overview.png)

### 2. 货位精准寻址、容量条与空间尺寸实时调节
![货位精准定位](docs/showcase/bin-focus.png)

### 3. 月台与叉车入库作业视角 & 园区规模参数控制
![月台与叉车作业](docs/showcase/forklift-dock.png)

### 4. 单据驱动的拣货与出库流程
![拣货与出库](docs/showcase/pick-flow.png)

---

## 核心特性

- **七段式空间编码寻址**：支持如 `P01-WH01-A-03-05-02-1`（园区-仓库-库区-巷道-货架-层-货位）全码、前缀或物料模糊搜索，镜头平滑飞抵并高亮目标货位。
- **真实持久化的仓储作业**：内置 Fastify + SQLite 后端，支持推荐上架、先进先出（FIFO）拣货分配、原子化移库以及单据确认/取消回滚，刷新页面库存不丢失。
- **全层级空间参数调节**：支持在园区、仓库、库区、巷道、货架、层、货位 7 个层级之间切换视图，并实时微调净尺寸与货架规模。
- **高性能 3D 渲染**：采用 `InstancedMesh` 批量渲染上千货位与货物，结合 `@react-three/drei` 的 `AdaptiveDpr` 在镜头交互时动态降采样、静止时恢复高清。
- **完整自动化验收**：覆盖纯领域规则单元测试、TypeScript 类型检查以及基于真实浏览器的端到端冒烟回归脚本。

---

## 技术栈与项目结构

| 目录 | 技术栈 | 职责 |
| :--- | :--- | :--- |
| `packages/domain` | TypeScript | 纯领域规则：编码解析/往返、上架推荐、FIFO 出库、原子移库 |
| `apps/api` | Fastify + SQLite | 本机 REST API（`127.0.0.1:8787`）与种子库存持久化 |
| `apps/web` | Vite + React + Three.js (`@react-three/fiber` / `drei`) | 3D 园区场景、叉车动画、空间导航与单据面板 |
| `seed/campus.json` | JSON | 临港示例园区 `P01`（成品仓 `WH01` + 原料仓 `WH02`，共 1,808 货位）配置 |
| `scripts/` | Node.js | 开发启动、浏览器端到端冒烟测试与视觉质量截图脚本 |

---

## 快速开始

需要 **Node.js 22.13+**。

```bash
git clone https://github.com/Zhengron/yard-twin.git
cd yard-twin
npm install
npm run dev
```

启动后访问：<http://127.0.0.1:5173>（后端接口运行在 `127.0.0.1:8787`，首次启动自动在 `data/yard.sqlite` 初始化种子库存）。

### 测试与构建

```bash
npm test       # 运行领域规则与 API 单元测试
npm run build  # TypeScript 类型检查 + 前端生产构建
```

---

## 第三方素材与许可说明

- 叉车与部分道具模型来源于 NVIDIA SimReady（CC BY 4.0）。
- 月台木箱/托盘点缀兼容 [Polyfork](https://polyfork.dev/) 模型（`timber-crate-ba0739.glb`、`freight-crate-and-sack-f49cbb.glb`、`material-pallet-6af263.glb`）。遵循其[许可说明](https://polyfork.dev/licensing)（禁止公开仓库再分发原始素材文件），本仓库不包含这些 `.glb` 文件；缺失时主场景与全部仓储功能正常运行，如需显示装饰点缀可自行从官网下载放入 `apps/web/public/polyfork/`。
- 本项目源码采用 [MIT License](LICENSE) 开源。
