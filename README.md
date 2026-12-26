# 数智物流

在浏览器里查看一座虚构物流园区，按编号飞到仓库、货架和货位，并办理入库、出库和移库。库存写在本机 SQLite，刷新后还在。

首期场景是临港示例园区 `P01`：成品仓 `WH01`、原料仓 `WH02`，共 1808 个货位。地址形如 `P01-WH01-A-03-05-02-1`。打开页面时站在成品仓内，从南侧俯视全部货架。

## 运行

需要 Node.js 22.13 或更高版本。

```text
cd D:\grok\yard-twin
npm install
npm run dev
```

打开 <http://127.0.0.1:5173>。接口在 `127.0.0.1:8787`，只接受本机访问。第一次启动会在 `data/yard.sqlite` 写入种子库存。

常用操作：

- 顶部搜索货位全码、货架前缀、仓库编号或物料。
- 打开后即在成品仓内。点「返回园区」看园区，再点「进入仓库」回到货架。
- 右侧办理入库、出库、移库。推荐成功后点「确认」，未完成的单据点「取消」。

## 检查

```text
npm test
npm run build
```

`npm test` 覆盖编号往返、上架、先进先出、库存不足、移库原子性，以及种子货位数。`npm run build` 做类型检查并产出 `apps/web/dist`。

场景改动后，在两个服务都已启动时另跑：

```text
node scripts/browser-smoke.mjs
```

该脚本驱动本机 Edge，走一遍搜索、进入仓库、入库确认、刷新和出库取消。截图留在 `data/smoke-shots/`。冒烟库是 `data/smoke.sqlite`，用完删除，避免下次误连。

## 布局

| 目录 | 内容 |
|------|------|
| `packages/domain` | 纯 TypeScript 规则 |
| `apps/api` | Fastify 与 SQLite |
| `apps/web` | Vite、React 与三维场景 |
| `seed/campus.json` | 园区规格 |

业务约束和续做入口写在 `AGENTS.md`。需求全文在 `D:\grok\notes\discussions\2026-10-31_yard-twin-prd.md`。

## Polyfork 点缀

月台旁木箱/托盘点缀使用 [Polyfork](https://polyfork.dev/) GLB（`apps/web/public/polyfork`），[许可](https://polyfork.dev/licensing)商用 OK、禁素材包再分发；不替换货架 InstancedMesh 与 SimReady 叉车主车。
