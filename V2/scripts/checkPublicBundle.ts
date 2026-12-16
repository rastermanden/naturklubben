/**
 * Bygger V2 og afviser bundtet, hvis medlemsudtrykket ligger i en fil,
 * gæster henter. Mønsteret er `MEMBER_ONLY_TERM` i `convex/memberOnlyTerm.ts`.
 *
 * `VITE_CONVEX_URL` skal være sat, for at buildet kan køre. Mangler den,
 * bruges en pladsholder, der ikke er et rigtigt deployment. Den skrives
 * ikke ud.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { MEMBER_ONLY_TERM } from '../convex/memberOnlyTerm.ts'

const root = path.resolve(import.meta.dirname, '..')

const TEXT_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.json',
  '.webmanifest',
  '.sw',
])

function build() {
  const env = { ...process.env }
  if (!env.VITE_CONVEX_URL) {
    env.VITE_CONVEX_URL = 'https://check.convex.cloud'
  }
  if (!env.VITE_BASE_PATH) {
    env.VITE_BASE_PATH = '/'
  }
  const result = spawnSync('npm', ['run', 'build'], {
    cwd: root,
    env,
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function shouldScan(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase()
  const ext = path.extname(filePath).toLowerCase()
  if (TEXT_EXTENSIONS.has(ext)) return true
  return base === 'sw' || base.startsWith('sw.')
}

function walk(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      found.push(...walk(full))
    } else if (entry.isFile() && shouldScan(full)) {
      found.push(full)
    }
  }
  return found
}

build()

const dist = path.join(root, 'dist')
const files = walk(dist)
const hits: string[] = []
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (MEMBER_ONLY_TERM.test(text)) {
    hits.push(path.relative(dist, file))
  }
}

if (hits.length > 0) {
  console.error('Medlemsudtrykket findes i dist:')
  for (const hit of hits) console.error(`  ${hit}`)
  process.exit(1)
}

console.log(`dist: ingen træf i ${files.length} filer`)
