import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const out='data/visual-quality'; mkdirSync(out,{recursive:true})
const browser=await puppeteer.launch({...(process.env.YARD_TWIN_BROWSER === 'chrome' ? {channel:'chrome'} : {executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}),headless:true})
const page=await browser.newPage(); const errors=[]; const results=[]
page.on('pageerror',e=>errors.push(String(e)))
try {
 await page.setViewport({width:1440,height:900,deviceScaleFactor:2})
 await page.goto(process.env.YARD_TWIN_WEB ?? 'http://127.0.0.1:5174')
 await page.waitForSelector('canvas')
 const dpr=()=>page.$eval('canvas',c=>c.width/c.getBoundingClientRect().width)
 await page.waitForFunction(()=>{const c=document.querySelector('canvas');return c&&Math.abs(c.width/c.getBoundingClientRect().width-1.5)<0.02})
 await new Promise(r=>setTimeout(r,1800))
 const initial=await dpr(); const rect=await (await page.$('canvas')).boundingBox()
 await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2); await page.mouse.down()
 let minimum=initial
 for(let i=1;i<=8;i++){await page.mouse.move(rect.x+rect.width/2+i*12,rect.y+rect.height/2); minimum=Math.min(minimum,await dpr())}
 await page.mouse.up()
 assert.ok(minimum<initial*0.9,`DPR did not regress: ${initial}/${minimum}`)
 await page.waitForFunction(()=>{const c=document.querySelector('canvas');return Math.abs(c.width/c.getBoundingClientRect().width-1.5)<0.02})
 results.push({initial,minimum,restored:await dpr()})
 for(const [width,height] of [[1440,900],[1024,768],[390,844]]) {
  await page.setViewport({width,height,deviceScaleFactor:1})
  await new Promise(r=>setTimeout(r,1200))
  const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,canvas:document.querySelector('canvas').getBoundingClientRect().width}))
  assert.ok(layout.scroll<=width+1,`horizontal overflow: ${JSON.stringify(layout)}`)
  assert.ok(layout.canvas>250,`canvas too narrow: ${layout.canvas}`)
  await page.screenshot({path:`${out}/${width}.png`,fullPage:true})
  results.push(layout)
 }
 assert.deepEqual(errors,[])
 writeFileSync(`${out}/report.json`,JSON.stringify({results,errors},null,2));console.log(JSON.stringify({results,errors}))
} finally {await browser.close()}
