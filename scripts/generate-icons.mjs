// Generates original SAMYAK Desktop raster icons locally (no third-party artwork):
//   distro/branding/samyak-icon.png (512x512)
//   distro/branding/samyak-icon.ico (256x256 PNG-in-ICO, used by Windows app/tray/NSIS)
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function mix(a, b, t) {
  return a + (b - a) * t
}

/** Draws the SAMYAK orb on a rounded dark square, entirely with local math. */
function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4)
  const margin = 0.035
  const radius = 0.2
  const set = (x, y, r, g, b, a) => {
    const i = (y * size + x) * 4
    buf[i] = Math.round(r)
    buf[i + 1] = Math.round(g)
    buf[i + 2] = Math.round(b)
    buf[i + 3] = Math.round(a)
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size

      // Rounded square mask.
      const qx = Math.max(Math.abs(u - 0.5) - (0.5 - margin - radius), 0)
      const qy = Math.max(Math.abs(v - 0.5) - (0.5 - margin - radius), 0)
      const corner = Math.sqrt(qx * qx + qy * qy)
      if (corner > radius) {
        set(x, y, 0, 0, 0, 0)
        continue
      }

      // Background navy gradient.
      let r = mix(10, 22, u)
      let g = mix(16, 34, v)
      let b = mix(44, 78, 1 - v)
      let a = 255

      // Orb body.
      const dx = u - 0.5
      const dy = v - 0.52
      const d = Math.sqrt(dx * dx + dy * dy)
      const orbR = 0.265
      if (d < orbR) {
        const t = Math.min(1, Math.max(0, Math.sqrt((dx + 0.075) ** 2 + (dy + 0.085) ** 2) / (orbR * 1.55)))
        r = mix(232, 44, t)
        g = mix(236, 34, t)
        b = mix(255, 130, t)
      }

      // Orbit ring (rotated ellipse).
      const angle = (-24 * Math.PI) / 180
      const rx = dx * Math.cos(angle) - dy * Math.sin(angle)
      const ry = dx * Math.sin(angle) + dy * Math.cos(angle)
      const ellipse = (rx / 0.43) ** 2 + (ry / 0.155) ** 2
      const ringWidth = 0.055
      if (Math.abs(Math.sqrt(ellipse) - 1) < ringWidth && d > orbR * 0.96) {
        const t = Math.min(1, Math.max(0, (u + v) / 2))
        r = mix(124, 51, t)
        g = mix(140, 214, t)
        b = mix(255, 192, t)
      }

      // Small cyan satellite dot.
      const sat = Math.sqrt((u - 0.81) ** 2 + (v - 0.32) ** 2)
      if (sat < 0.036) {
        r = 51
        g = 214
        b = 192
      }

      // Soft inner highlight for the orb edge.
      if (d < orbR && d > orbR - 0.012) {
        r = mix(r, 244, 0.35)
        g = mix(g, 247, 0.35)
        b = mix(b, 255, 0.35)
      }

      set(x, y, r, g, b, a)
    }
  }
  return encodePng(size, size, buf)
}

function encodeIco(png, size) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  const entry = Buffer.alloc(16)
  entry[0] = size >= 256 ? 0 : size
  entry[1] = size >= 256 ? 0 : size
  entry[2] = 0
  entry[3] = 0
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(22, 12)
  return Buffer.concat([header, entry, png])
}

const outDir = resolve(root, 'distro', 'branding')
mkdirSync(outDir, { recursive: true })
const png512 = renderIcon(512)
writeFileSync(resolve(outDir, 'samyak-icon.png'), png512)
const ico = encodeIco(renderIcon(256), 256)
writeFileSync(resolve(outDir, 'samyak-icon.ico'), ico)
console.log(`icons written: samyak-icon.png (${png512.length} bytes), samyak-icon.ico (${ico.length} bytes)`)
