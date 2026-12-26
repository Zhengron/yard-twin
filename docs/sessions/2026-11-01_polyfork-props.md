# 2026-11-01 Polyfork 月台/通道点缀

## 目标

在数智物流（yard-twin）月台旁与仓内南侧通道边加少量木箱 + 托盘，增强货感；不替换货架 InstancedMesh、库存色、SimReady 叉车主车。

## 资产

| 文件 | 来源 |
|------|------|
| `apps/web/public/polyfork/timber-crate-ba0739.glb` | 本机调研样例复制 |
| `apps/web/public/polyfork/freight-crate-and-sack-f49cbb.glb` | 本机调研样例复制 |
| `apps/web/public/polyfork/material-pallet-6af263.glb` | CDN `https://polyfork.dev/cdn/material-pallet-6af263.glb` |

许可：商用 OK；禁止再分发素材包；产品内嵌出货 OK。页脚与 README 留 Polyfork + 许可链接。

## 代码

- `apps/web/src/scene/props.tsx`：`POLYFORK` 路径、`YardCargoAccent`（`prepare` 米制接地）
- `apps/web/src/scene/Yard.tsx`：Suspense 内挂载 `YardCargoAccent`
- `apps/web/src/App.tsx`：页脚署名

## 放置

- 每个月台南侧（园区侧）各 2 处：托盘+木箱、货运箱堆
- 进仓后南通道靠墙/靠边 3 处：托盘+木箱、货运箱、空托盘；避开巷道中央与输送线中段

## 质量门

按 `AGENTS.md`：`npm test` → `npm run build` → 起冒烟 API/Vite → `node scripts/browser-smoke.mjs` → 停进程并删除 `data/smoke.sqlite*`。不 commit。

## 验证结果（Asia/Shanghai 2026-11-01）

- 
pm test：domain 24 pass，api 5 pass
- 
pm run build：exit 0（index-Bfe__5yW.js 1242.20 kB）
- rowser-smoke：exit 0；errors: []；有货确认前后 542；画布约 880×826
- 冒烟端口 8799/5174 已停；data/smoke.sqlite* 已删
- 未 commit
