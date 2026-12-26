# 数智物流

本地园区数字孪生 v0.1，目录 `D:\grok\yard-twin`。需求真相源是 `D:\grok\notes\discussions\2026-10-31_yard-twin-prd.md`。本文件只写开工时要用的路径、质量门和不能漂的规则。通用纪律仍以 `D:\grok\AGENTS.md` 为准。

## 质量门

在 `D:\grok\yard-twin` 执行：

| 顺序 | 命令 | 通过标准 |
|------|------|----------|
| 1 | `npm test` | `@yard-twin/domain` 与 `@yard-twin/api` 全部通过 |
| 2 | `npm run build` | 三个包 `tsc --noEmit` 通过，并且 `vite build` 退出码为 0 |
| 3 | 场景或面板有改动时 | 先起 API 与 Vite，再跑 `node scripts/browser-smoke.mjs` |

浏览器冒烟使用本机 Edge：`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`。当前环境没有独立的浏览器 MCP，验收以该脚本和截图为准。冒烟会写 `data/smoke.sqlite`，看完删掉这三个文件：`data/smoke.sqlite`、`data/smoke.sqlite-wal`、`data/smoke.sqlite-shm`。不要把它和用户库 `data/yard.sqlite` 混在一起。

改领域规则或接口后必须重跑第 1、2 步。只改三维表现时，第 1 步仍要绿，并且要重跑第 3 步，看近景货格是否还在画面里。

## 启动

```text
npm install
npm run dev
```

- API：`127.0.0.1:8787`，只绑本机。环境变量 `YARD_TWIN_PORT`、`YARD_TWIN_DB`（默认 `data/yard.sqlite`）。
- 页面：`127.0.0.1:5173`，`/api` 代理到 8787。
- 空库按 `seed/campus.json` 播种。库里的货位数和种子不一致时，服务拒绝启动，提示删除该 sqlite 后重开。
- Node 要求 `>= 22.13`，因为 API 使用 `node:sqlite`。

## 目录

| 路径 | 职责 |
|------|------|
| `packages/domain` | 编号、检索、上架、先进先出、移库、汇总、种子展开。不依赖 Three.js |
| `apps/api` | Fastify 事务与 SQLite。规则调用 domain，不在路由里重写 |
| `apps/web` | 园区三维、寻址和作业面板 |
| `seed/campus.json` | 场景规格。货位由规格展开，文件里不手写每一行 |
| `scripts/dev.mjs` | 同时拉起 API 和 Vite，退出时 `taskkill /T` |
| `docs/sessions/` | 执行备忘。续做先读最新一篇 |

## 不能漂的规则

- 全码 `P01-WH01-A-03-05-02-1`。前两段是仓库，前五段是货架，七段是货位。深度只能是 1 或 2。
- 一货位一种 SKU，容量 80。上架整单进一个货位，不拆单。跳过锁定、预约，以及已放其他 SKU 或放不下的货位。先补同一仓库、同一 SKU、编号最小的货位；没有再在首选库区找空货位，先低层、再编号小。成品首选 `WH01-A`，原料首选 `WH02-R`。
- 出库按 `inboundAt` 先进先出。件数不够则一行都不分配。画面上的拣货顺序按货位编号，不按时间。黄色只标最近一张已预约出库单。
- 移库两端一起变，失败则两端都不变。
- 今日入库、今日出库按本地日历日统计当天创建的入出库单。移库不进这两个数。
- 货格按状态分成多份 `InstancedMesh`，纯色材质，并且 `frustumCulled={false}`。实例网格的包围体在原点，近景相机会把货格全部裁掉。
- 仓库名、月台号、拣货序号用画布精灵。不要用 drei 的 `Html`，它在 React 19 下卸载会报错。
- 飞镜头期间不要依赖「禁用 OrbitControls 后 `update()` 会提前返回」。该调用仍会按当前相机重算球坐标。
- 缩放范围大约从 1.2 米到园区长边的 1.7 倍。货格网格保持 `frustumCulled={false}`。
- 尺寸规则在 `packages/domain/src/scale.ts`。同级带宽大约是现有值的 0.75 到 1.35 倍，并且必须仍能放下货架、环路和月台。同一库区的巷距、货格、层高、货位净尺寸共用。不要为了单格尺寸去改货位数量。
- 打开页面时已经在成品仓内，镜头在货架中心的南偏东高处，俯视该仓全部货架。点「返回园区」才看园区。仓库级缩放在仓内也用这个俯视。
- 货架按库区铺到东西北三侧墙边，南侧留下叉车通道。成品仓 A 区 6 巷 11 架、B 区 6 巷 10 架，原料仓 5 巷 16 架。种子一共 1808 个货位、542 个有货、8 个锁定。改货架数量后，旧的 `data/yard.sqlite` 与种子不一致，接口会拒绝启动。
- 进仓后的地面有存储、通道、月台。货架立柱和横梁按该库区的层数和外形现算，蓝立柱、橙横梁。有货货位叠纸箱，状态色留在货格底板上。
- 叉车、托盘、纸箱、输送线用 `apps/web/public/props` 里的四个 glb。模型是 NVIDIA SimReady，CC BY 4.0，页脚保留来源链接。按模型自身的米制摆放，高度封顶，避免把整段设备拉到占满仓库。不要下载 3.2 GB 整包。
- 月台旁/南侧通道边的木箱与托盘点缀用 `apps/web/public/polyfork` 的 Polyfork GLB（timber-crate、freight-crate、material-pallet）。只做货感点缀，不替换货架 InstancedMesh、库存色、SimReady 叉车主车。商用 OK，禁止把素材包再分发；页脚保留 Polyfork 与许可链接。
- 已预约单据可由靠在该仓月台的叉车执行。出库和移库源货位是取货，入库和移库目标是置货。状态按待命、驶向货位、抬叉、取货或置货、返回月台切换。路线只走月台、南侧通道、货架南面。货叉行程 0 到 1.51 米，更高的纸箱自己补完高度。动画结束后才整单确认，中途取消不写库存。车头是模型局部 +Z，偏航用 `yawForNosePlusZ`，与位移同向。

## 明确不做

登录、波次、承运商、AGV、计费、拖拽布局。这些在 PRD 里放到 v0.2 及以后。不要把 `notes/discussions/2026-10-31_voxel-bay-prd.md` 的像素风方案并进本项目。

用户未要求时不要 `commit` 或 `push`。
