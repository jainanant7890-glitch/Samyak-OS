import { describe, expect, it } from 'vitest'
import { utimesSync } from 'node:fs'
import { join } from 'node:path'
import { extractPdfText } from '../src/pdf-text'
import { parseQuery } from '../src/query'
import { SecondBrain } from '../src/second-brain'
import { makePdf, tempDir, writeFixture } from './helpers'

const NOW = new Date(2026, 11, 21, 12, 0, 0) // 21 Dec 2026, local time

function setMtime(path: string, date: Date): void {
  utimesSync(path, date, date)
}

describe('parseQuery', () => {
  it('parses last month, pdf type, and topic keywords', () => {
    const parsed = parseQuery(
      'Find my PDFs from last month about computer science, summarize each with its real Linux path, and suggest how to organize that folder.',
      NOW
    )
    expect(parsed.extensions).toEqual(['.pdf'])
    expect(parsed.dateLabel).toBe('last month')
    expect(new Date(parsed.dateFrom as number).getMonth()).toBe(10) // November
    expect(new Date(parsed.dateFrom as number).getDate()).toBe(1)
    expect(new Date(parsed.dateTo as number).getMonth()).toBe(11) // December
    expect(new Date(parsed.dateTo as number).getDate()).toBe(1)
    expect(parsed.keywords).toEqual(['computer', 'science'])
  })

  it('parses month names, years, and relative windows', () => {
    const november = parseQuery('pdfs from november about databases', NOW)
    expect(november.dateLabel).toBe('november 2026')
    expect(november.keywords).toEqual(['databases'])

    const futureMonth = parseQuery('pdfs from december 2026', new Date(2026, 5, 10))
    expect(futureMonth.dateLabel).toBe('december 2026')

    const days = parseQuery('text files about rust from last 7 days', NOW)
    expect(days.extensions).toEqual(['.txt'])
    expect(days.dateLabel).toBe('last 7 days')
    expect(days.keywords).toEqual(['rust'])
  })
})

describe('PDF text extraction', () => {
  it('extracts text from plain and FlateDecode PDF streams', () => {
    const plain = extractPdfText(makePdf('Computer science graph algorithms'))
    expect(plain).toContain('Computer science graph algorithms')
    const compressed = extractPdfText(makePdf('Computer science database indexing', { compress: true }))
    expect(compressed).toContain('Computer science database indexing')
  })
})

describe('SecondBrain', () => {
  it('indexes only explicit folders and filters by type, date, and topic', () => {
    const root = tempDir()
    const folder = join(root, 'papers')
    const config = join(root, 'brain.json')
    const index = join(root, 'brain-index.json')

    const alg = writeFixture(folder, 'cs-algorithms.pdf', makePdf('Computer science notes on graph algorithms and complexity.'))
    const db = writeFixture(folder, 'cs-databases.pdf', makePdf('Computer science database indexing and query planning.', { compress: true }))
    const old = writeFixture(folder, 'cs-old.pdf', makePdf('Computer science old paper from October.'))
    const cooking = writeFixture(folder, 'cooking-recipes.pdf', makePdf('Cooking recipes for pasta and sauces.'))
    const note = writeFixture(folder, 'cs-notes.txt', 'Computer science text notes from November.')
    const recent = writeFixture(folder, 'cs-recent.pdf', makePdf('Computer science paper from this month.'))
    const hidden = writeFixture(folder, 'noise.bin', 'Computer science binary noise')

    setMtime(alg, new Date(2026, 10, 10, 10, 0, 0))
    setMtime(db, new Date(2026, 10, 18, 10, 0, 0))
    setMtime(old, new Date(2026, 9, 15, 10, 0, 0))
    setMtime(cooking, new Date(2026, 10, 12, 10, 0, 0))
    setMtime(note, new Date(2026, 10, 20, 10, 0, 0))
    setMtime(recent, new Date(2026, 11, 5, 10, 0, 0))
    setMtime(hidden, new Date(2026, 10, 11, 10, 0, 0))

    const brain = new SecondBrain(config, index)
    const added = brain.addFolder(folder)
    expect(added.path).toBe(folder)
    expect(added.documentCount).toBe(6) // bin file is ignored
    expect(brain.listDocuments().every((doc) => doc.path.startsWith(folder))).toBe(true)

    const response = brain.search(
      'Find my PDFs from last month about computer science, summarize each with its real Linux path, and suggest how to organize that folder.',
      25,
      NOW
    )
    const names = response.results.map((result) => result.document.name).sort()
    expect(names).toEqual(['cs-algorithms.pdf', 'cs-databases.pdf'])
    expect(response.results.every((result) => result.document.path.startsWith(folder))).toBe(true)
    expect(response.results.every((result) => result.document.ext === '.pdf')).toBe(true)

    // Date-only query includes every PDF from last month.
    const allPdfs = brain.search('pdfs from last month', 25, NOW)
    expect(allPdfs.results.map((result) => result.document.name).sort()).toEqual([
      'cooking-recipes.pdf',
      'cs-algorithms.pdf',
      'cs-databases.pdf'
    ])

    // Removing the folder drops its documents from search but leaves files on disk.
    brain.removeFolder(added.id)
    expect(brain.listDocuments()).toEqual([])
    expect(brain.search('computer science', 25, NOW).results).toEqual([])
    expect(brain.search('pdfs from last month', 25, NOW).results).toEqual([])

    // Re-adding the same folder works after removal.
    const readded = brain.addFolder(folder)
    expect(readded.documentCount).toBe(6)
    const reindexed = brain.reindex()
    expect(reindexed[0].documentCount).toBe(6)
  })

  it('rejects root folder and returns absolute paths', () => {
    const root = tempDir()
    const brain = new SecondBrain(join(root, 'brain.json'), join(root, 'index.json'))
    expect(() => brain.addFolder('/')).toThrow(/filesystem root/i)
    expect(() => brain.addFolder(join(root, 'does-not-exist'))).toThrow(/does not exist/i)
  })

  it('builds summary prompts that contain the absolute path for citation', () => {
    const root = tempDir()
    const folder = join(root, 'docs')
    const file = writeFixture(folder, 'paper.pdf', makePdf('Computer science paper about compilers.'))
    const brain = new SecondBrain(join(root, 'brain.json'), join(root, 'index.json'))
    brain.addFolder(folder)
    const doc = brain.listDocuments()[0]
    expect(doc.path).toBe(file)
    const messages = brain.summarizeMessages(doc)
    expect(messages[1].content).toContain(doc.path)
    expect(messages[1].content).toContain(`[${doc.path}]`)
  })
})
