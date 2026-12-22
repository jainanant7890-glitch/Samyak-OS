// Writes SHA256SUMS-windows.txt for top-level Windows artifacts in release/windows.
// Marked unsigned RC unless a signing certificate was configured during the build.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'release', 'windows')

if (!existsSync(dir)) {
  console.log('release/windows does not exist. Run npm run dist:win first.')
  process.exit(2)
}

const files = readdirSync(dir)
  .filter((name) => /\.(exe|msi|zip|blockmap)$/i.test(name))
  .filter((name) => {
    const full = join(dir, name)
    return statSync(full).isFile()
  })
  .sort()

if (files.length === 0) {
  console.log('No Windows artifacts found in release/windows.')
  process.exit(2)
}

const lines = []
for (const name of files) {
  const hash = createHash('sha256').update(readFileSync(join(dir, name))).digest('hex')
  lines.push(`${hash}  ${name}`)
  console.log(lines[lines.length - 1])
}
const outFile = join(dir, 'SHA256SUMS-windows.txt')
const unsignedNote = process.env.SAMYAK_SIGNED === '1'
  ? 'Signing: signed artifacts (configured by release owner).\n'
  : 'Signing: UNSIGNED RC CANDIDATE. Verify hashes and signing policy before distribution.\n'
writeFileSync(outFile, `${unsignedNote}${lines.join('\n')}\n`, 'utf8')
console.log(`\nChecksums written to ${outFile}`)
