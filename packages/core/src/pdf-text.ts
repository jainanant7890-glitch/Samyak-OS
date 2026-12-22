import { inflateSync } from 'node:zlib'

/**
 * Minimal pure-JS PDF text extractor.
 * It reads uncompressed content streams and FlateDecode streams, then collects
 * literal and hex strings inside BT/ET text blocks. It is intentionally small:
 * when a PDF cannot be decoded, the caller keeps the file indexed by name and
 * marks that text extraction was not possible.
 */

function decodeLiteral(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_match, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8))
    )
}

function decodeHex(value: string): string {
  const clean = value.replace(/[^0-9a-fA-F]/g, '')
  let result = ''
  for (let index = 0; index + 1 < clean.length; index += 2) {
    result += String.fromCharCode(Number.parseInt(clean.slice(index, index + 2), 16))
  }
  return result
}

function extractFromContentStream(content: string): string {
  const out: string[] = []
  const blockPattern = /BT([\s\S]*?)ET/g
  let block: RegExpExecArray | null
  while ((block = blockPattern.exec(content)) !== null) {
    const body = block[1]
    const tokenPattern = /\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>|(Td|TD|T\*|Tj|TJ|'|")/g
    let token: RegExpExecArray | null
    while ((token = tokenPattern.exec(body)) !== null) {
      if (token[1] !== undefined) {
        out.push(decodeLiteral(token[1]))
      } else if (token[2] !== undefined) {
        const decoded = decodeHex(token[2])
        if (decoded.trim()) out.push(decoded)
      } else if (token[3] === 'Td' || token[3] === 'TD' || token[3] === 'T*' || token[3] === "'") {
        out.push('\n')
      }
    }
  }
  return out.join(' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
}

export function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1')
  const chunks: string[] = []
  const streamPattern = /stream\r?\n/g
  let match: RegExpExecArray | null
  let guard = 0
  while ((match = streamPattern.exec(raw)) !== null && guard < 5000) {
    guard += 1
    const start = match.index + match[0].length
    const end = raw.indexOf('endstream', start)
    if (end < 0) break
    const dictStart = raw.lastIndexOf('<<', match.index)
    const dict = raw.slice(dictStart >= 0 ? dictStart : Math.max(0, match.index - 400), match.index)
    let data = Buffer.from(raw.slice(start, end), 'latin1')
    if (/\/FlateDecode/.test(dict)) {
      if (/\/Predictor/.test(dict)) {
        streamPattern.lastIndex = end + 9
        continue
      }
      try {
        data = inflateSync(data)
      } catch {
        streamPattern.lastIndex = end + 9
        continue
      }
    } else if (/\/Filter\s*\/(?!FlateDecode)/.test(dict)) {
      streamPattern.lastIndex = end + 9
      continue
    }
    const content = data.toString('latin1')
    if (/BT[\s\S]*?ET/.test(content)) {
      const text = extractFromContentStream(content)
      if (text.trim()) chunks.push(text)
    }
    streamPattern.lastIndex = end + 9
  }
  return chunks
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, 200000)
}
