import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'

export function tempDir(prefix = 'samyak-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

/** Creates a tiny, valid-enough PDF with a single text block for tests. */
export function makePdf(text: string, options: { compress?: boolean } = {}): Buffer {
  const content = `BT /F1 12 Tf 72 720 Td (${escapePdfText(text)}) Tj ET`
  if (options.compress) {
    const compressed = deflateSync(Buffer.from(content, 'latin1'))
    const stream = compressed.toString('latin1')
    return Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
        `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
        `3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n` +
        `4 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n${stream}\nendstream\nendobj\n` +
        `trailer\n<< /Root 1 0 R >>\n%%EOF\n`,
      'latin1'
    )
  }
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
      `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n` +
      `4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n` +
      `trailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1'
  )
}

export function writeFixture(folder: string, name: string, data: Buffer | string): string {
  mkdirSync(folder, { recursive: true })
  const path = join(folder, name)
  writeFileSync(path, data)
  return path
}

/** Creates a streaming SSE Response for a fake fetch implementation. */
export function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`)
        )
      }
      const donePayload = {
        choices: [{ delta: {}, finish_reason: 'stop' }]
      }
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(donePayload)}\n\n`))
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    }
  })
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  })
}
