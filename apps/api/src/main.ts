import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.YARD_TWIN_PORT ?? 8787)
const dbPath = process.env.YARD_TWIN_DB ?? resolve(root, 'data/yard.sqlite')
const specPath = resolve(root, 'seed/campus.json')
const { app } = createApp({ dbPath, specPath })

await app.listen({ port, host: '127.0.0.1' })
console.log(`yard-twin api http://127.0.0.1:${port}`)
