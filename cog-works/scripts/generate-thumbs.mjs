#!/usr/bin/env node
/**
 * Generate display images. Card masters stay in public/; the mumuFrens v2 PNG masters live in
 * masters/mumuFrensv2/, outside public/, so they are kept in the repo but not deployed.
 *
 * Requires ffmpeg with libwebp.
 *
 *   node scripts/generate-thumbs.mjs
 *
 * Outputs:
 *   public/images/card-images/thumbs/<name>.webp   (max width 480)
 *   public/images/mumuFrensv2Images/thumbs/<id>.webp (max edge 400)
 *   public/images/mumuFrensv2Images/full/<id>.webp   (original size, for the gallery modal)
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    child.stderr.on('data', (chunk) => { err += chunk })
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${cmd} ${args.join(' ')} failed (${code}): ${err.slice(-400)}`))
    })
  })
}

async function convert(src, dest, scaleFilter, quality = 72) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  if (fs.existsSync(dest) && fs.statSync(dest).mtimeMs >= fs.statSync(src).mtimeMs) return 'skip'
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', src,
    '-vf', scaleFilter,
    '-c:v', 'libwebp',
    '-quality', String(quality),
    '-compression_level', '4',
    dest,
  ])
  return 'wrote'
}

async function mapPool(items, limit, worker) {
  let i = 0
  let wrote = 0
  let skipped = 0
  async function next() {
    while (i < items.length) {
      const item = items[i++]
      const result = await worker(item)
      if (result === 'skip') skipped++
      else wrote++
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next))
  return { wrote, skipped }
}

const cardDir = path.join(root, 'public/images/card-images/arts')
const cardOut = path.join(root, 'public/images/card-images/thumbs')
const cardFiles = fs.readdirSync(cardDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))

const mumuDir = path.join(root, 'masters/mumuFrensv2')
const mumuPublic = path.join(root, 'public/images/mumuFrensv2Images')
const mumuOut = path.join(mumuPublic, 'thumbs')
const mumuFullOut = path.join(mumuPublic, 'full')
const mumuFiles = fs.readdirSync(mumuDir).filter((f) => /^\d+\.png$/i.test(f))

const cards = await mapPool(cardFiles, 6, (file) => {
  const base = file.replace(/\.[^.]+$/, '')
  return convert(
    path.join(cardDir, file),
    path.join(cardOut, `${base}.webp`),
    "scale='min(480,iw)':-2",
  )
})

const mumus = await mapPool(mumuFiles, 4, (file) => {
  const base = file.replace(/\.[^.]+$/, '')
  return convert(
    path.join(mumuDir, file),
    path.join(mumuOut, `${base}.webp`),
    "scale='min(400,iw)':'min(400,ih)':force_original_aspect_ratio=decrease",
  )
})

const mumuFull = await mapPool(mumuFiles, 4, (file) => {
  const base = file.replace(/\.[^.]+$/, '')
  return convert(path.join(mumuDir, file), path.join(mumuFullOut, `${base}.webp`), 'null', 90)
})

console.log(`card thumbs: wrote ${cards.wrote}, skipped ${cards.skipped}, total ${cardFiles.length}`)
console.log(`mumu thumbs: wrote ${mumus.wrote}, skipped ${mumus.skipped}, total ${mumuFiles.length}`)
console.log(`mumu full: wrote ${mumuFull.wrote}, skipped ${mumuFull.skipped}, total ${mumuFiles.length}`)
