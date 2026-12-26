import { spawn } from 'node:child_process'

const children = [
  spawn('npm', ['run', 'dev', '-w', '@yard-twin/api'], { stdio: 'inherit', shell: true }),
  spawn('npm', ['run', 'dev', '-w', '@yard-twin/web'], { stdio: 'inherit', shell: true }),
]

function stop() {
  for (const child of children) {
    if (!child.pid) continue
    spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { shell: true, stdio: 'ignore' })
  }
}

process.on('SIGINT', () => {
  stop()
  process.exit(0)
})
process.on('SIGTERM', () => {
  stop()
  process.exit(0)
})
