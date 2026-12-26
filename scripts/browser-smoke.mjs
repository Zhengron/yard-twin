import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import puppeteer from 'puppeteer-core'

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const out = resolve('data/smoke-shots')
mkdirSync(out, { recursive: true })
const errors = []

const browser = await puppeteer.launch({
  ...(process.env.YARD_TWIN_BROWSER === 'chrome' ? { channel: 'chrome' } : { executablePath: edge }),
  headless: true,
  args: ['--headless=new', '--window-size=1440,900', ...(process.env.YARD_TWIN_SOFTWARE_GL === '1' ? ['--use-angle=swiftshader'] : [])],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() !== 'error') return
  const text = message.text()
  if (text.includes('favicon') || text.includes('404')) return
  errors.push(text)
})

async function clickButton(label) {
  const clicked = await page.evaluate((text) => {
    const node = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === text)
    if (!(node instanceof HTMLButtonElement)) return false
    node.click()
    return true
  }, label)
  if (!clicked) throw new Error(`找不到按钮：${label}`)
}

async function setInput(selector, value) {
  await page.$eval(
    selector,
    (element, next) => {
      const prototype = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
      prototype?.set?.call(element, next)
      element.dispatchEvent(new Event('input', { bubbles: true }))
    },
    value,
  )
}

async function inventoryState() {
  return page.evaluate(async () => {
    const response = await fetch('/api/snapshot')
    if (!response.ok) throw new Error(`snapshot HTTP ${response.status}`)
    const snapshot = await response.json()
    return { qty: snapshot.bins.reduce((sum, bin) => sum + bin.qty, 0),
      done: snapshot.orders.filter(order => order.status === 'done').map(order => order.id).sort() }
  })
}

async function bodyHas(text) {
  return page.evaluate((needle) => document.body.innerText.includes(needle), text)
}

try {
  const web = process.env.YARD_TWIN_WEB ?? 'http://127.0.0.1:5173'
  await page.goto(web, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForFunction(() => document.body.innerText.includes('数智物流'), { timeout: 30000, polling: 'mutation' })
  await page.waitForFunction(() => [...document.querySelectorAll('.kpis > span')].some(item => item.textContent === '货位 1808'), { timeout: 30000, polling: 'mutation' })
  await page.waitForFunction(() => document.body.innerText.includes('返回园区'), { timeout: 30000, polling: 'mutation' })
  await new Promise((resolveWait) => setTimeout(resolveWait, 1500))
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '1-campus.png') })

  await page.click('.legend button:nth-child(5)')
  await page.waitForFunction(() => document.querySelector('.legend button:nth-child(5)')?.getAttribute('aria-pressed') === 'true')
  await page.click('.legend button:first-child')
  await setInput('input[aria-label="寻址"]', 'P01-WH01')
  await clickButton('寻址')
  await page.waitForFunction(
    () => [...document.querySelectorAll('button')].some((item) => item.textContent?.trim() === '进入仓库'),
    { timeout: 30000, polling: 'mutation' },
  )

  await clickButton('进入仓库')
  await page.waitForFunction(() => document.body.innerText.includes('返回园区'), { timeout: 30000, polling: 'mutation' })
  await new Promise((resolveWait) => setTimeout(resolveWait, 1200))
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '2-interior.png') })

  await setInput('input[aria-label="寻址"]', 'P01-WH01-A-03-05-02-1')
  await clickButton('寻址')
  await page.waitForFunction(() => document.body.innerText.includes('P01-WH01-A-03-05-02-1'), { timeout: 30000, polling: 'mutation' })
  await page.waitForFunction(() => document.body.innerText.includes('货位宽'), { timeout: 30000, polling: 'mutation' })
  await new Promise((resolveWait) => setTimeout(resolveWait, 1200))
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '3-bin.png') })
  await clickButton('货位级')
  await new Promise((resolveWait) => setTimeout(resolveWait, 1200))
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '5-bin-zoom.png') })
  await clickButton('园区级')

  await setInput('input[aria-label="寻址"]', 'P01-WH01-A-03-05')
  await clickButton('寻址')
  await page.waitForFunction(() => document.body.innerText.includes('P01-WH01-A-03-05'), { timeout: 30000, polling: 'mutation' })

  await setInput('input[aria-label="寻址"]', '电机')
  await clickButton('寻址')
  await page.waitForFunction(() => document.body.innerText.includes('FG-MOTOR'), { timeout: 30000, polling: 'mutation' })

  await setInput('input[aria-label="寻址"]', 'P01-WH01-A-03-05-02-3')
  await clickButton('寻址')
  await page.waitForFunction(() => document.body.innerText.includes('深度只能是 1 或 2'), { timeout: 30000, polling: 'mutation' })

  const before = await page.evaluate(() => {
    const line = [...document.querySelectorAll('.kpis span')].find((item) => item.textContent?.startsWith('有货'))
    return line?.textContent ?? ''
  })
  const initialInventory = await inventoryState()
  await clickButton('推荐货位')
  await page.waitForFunction(() => document.body.innerText.includes('待确认'), { timeout: 30000, polling: 'mutation' })
  await clickButton('确认')
  await page.waitForFunction(() => document.body.innerText.includes('完成'), { timeout: 30000, polling: 'mutation' })
  const after = await page.evaluate(() => {
    const line = [...document.querySelectorAll('.kpis span')].find((item) => item.textContent?.startsWith('有货'))
    return line?.textContent ?? ''
  })

  const confirmedInventory = await inventoryState()
  if (confirmedInventory.qty !== initialInventory.qty + 10) throw new Error('入库确认数量不符')
  console.log('[EXEC] Reloading page with normal browser renderer')
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForFunction(() => document.body.innerText.includes('完成'), { timeout: 30000, polling: 'mutation' })

  const reloadedInventory = await inventoryState()
  if (JSON.stringify(reloadedInventory) !== JSON.stringify(confirmedInventory)) throw new Error('刷新后库存或完成单据不一致')
  await clickButton('按上方物料分配拣货')
  await page.waitForFunction(() => document.body.innerText.includes('待确认'), { timeout: 30000, polling: 'mutation' })
  await new Promise((resolveWait) => setTimeout(resolveWait, 1200))
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '4-pick.png') })
  await clickButton('取货')
  await page.waitForFunction(() => document.body.innerText.includes('驶向货位'), { timeout: 30000, polling: 'mutation' })
  await clickButton('取消')
  await page.waitForFunction(() => document.body.innerText.includes('已取消'), { timeout: 30000, polling: 'mutation' })

  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, '6-fork-cancelled.png') })
  const cancelledInventory = await inventoryState()
  if (JSON.stringify(cancelledInventory) !== JSON.stringify(confirmedInventory)) throw new Error('取消叉车作业改变了库存或完成单据')
  const canvas = await page.$('canvas')
  const box = canvas ? await canvas.boundingBox() : null
  console.log(JSON.stringify({ before, after, canvas: box, errors }, null, 2))
  if (!box || box.width < 400 || box.height < 300) throw new Error('三维视口尺寸异常')
  if (!(await bodyHas('已取消'))) throw new Error('取消后的单据没有留下')
  if (errors.length > 0) throw new Error(errors.join('\n'))
} catch (error) {
  const text = await page.evaluate(() => document.body.innerText.slice(0, 1500)).catch(() => '')
  console.log('[EXEC] screenshot')
  await page.screenshot({ path: resolve(out, 'fail.png') }).catch(() => {})
  console.error(text)
  throw error
} finally {
  await browser.close()
}
