import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

describe('forsidefilm', () => {
  it('ligger som statiske filer og er ikke med i precachen', () => {
    const mp4 = readFileSync(path.join(root, 'public/film/naturklubben.mp4'))
    const poster = readFileSync(path.join(root, 'public/film/poster.jpg'))
    expect(mp4.byteLength).toBeGreaterThan(100_000)
    expect(mp4.byteLength).toBeLessThan(4_000_000)
    expect(poster.byteLength).toBeGreaterThan(1000)
    expect(poster.byteLength).toBeLessThan(500_000)

    const vite = readFileSync(path.join(root, 'vite.config.ts'), 'utf8')
    const glob = vite.match(/globPatterns:\s*\[[^\]]+\]/)?.[0] ?? ''
    expect(glob).not.toContain('mp4')
    expect(glob).toContain('webmanifest')
  })
})
