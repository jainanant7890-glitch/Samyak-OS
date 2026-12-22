import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, join, parse, resolve } from 'node:path'
import { AtomicJsonStore } from './atomic-store'
import {
  ChatMessage,
  IndexedDocument,
  IndexedFolder,
  SearchResponse,
  SearchResult
} from './api-types'
import { isPathInside } from './path-utils'
import { extractPdfText } from './pdf-text'
import { parseQuery } from './query'

interface BrainConfig {
  version: 1
  folders: IndexedFolder[]
}

interface BrainIndex {
  version: 1
  documents: IndexedDocument[]
}

export const SUPPORTED_EXTENSIONS = [
  '.pdf',
  '.txt',
  '.md',
  '.markdown',
  '.rst',
  '.tex',
  '.csv'
] as const

const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_TEXT_CHARS = 200_000
const MAX_FILES_PER_FOLDER = 5000
const MAX_DEPTH = 8
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', '__pycache__'])

function countOccurrences(haystack: string, needle: string, cap = 50): number {
  if (!needle) return 0
  let count = 0
  let position = 0
  while (count < cap) {
    const found = haystack.indexOf(needle, position)
    if (found < 0) break
    count += 1
    position = found + needle.length
  }
  return count
}

function makeSnippet(text: string, keywords: string[]): string {
  if (!text) return ''
  const lower = text.toLowerCase()
  let position = -1
  let matched = ''
  for (const keyword of keywords) {
    const found = lower.indexOf(keyword)
    if (found >= 0 && (position < 0 || found < position)) {
      position = found
      matched = keyword
    }
  }
  if (position < 0) {
    return text.slice(0, 180).replace(/\s+/g, ' ').trim()
  }
  const start = Math.max(0, position - 70)
  const end = Math.min(text.length, position + matched.length + 110)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${
    end < text.length ? '…' : ''
  }`
}

/**
 * Second Brain: an explicit-folder document index.
 * It only reads folders the user selected through the native folder picker.
 * Indexing never moves, rewrites, or uploads files.
 */
export class SecondBrain {
  private readonly configStore: AtomicJsonStore<BrainConfig>
  private readonly indexStore: AtomicJsonStore<BrainIndex>

  constructor(
    configPath: string,
    indexPath: string,
    private readonly pdfExtractor: (buffer: Buffer) => string = extractPdfText
  ) {
    this.configStore = new AtomicJsonStore<BrainConfig>(configPath, () => ({
      version: 1,
      folders: []
    }))
    this.indexStore = new AtomicJsonStore<BrainIndex>(indexPath, () => ({
      version: 1,
      documents: []
    }))
  }

  private readConfig(): BrainConfig {
    const data = this.configStore.read()
    return { version: 1, folders: Array.isArray(data.folders) ? data.folders : [] }
  }

  private readIndex(): BrainIndex {
    const data = this.indexStore.read()
    return { version: 1, documents: Array.isArray(data.documents) ? data.documents : [] }
  }

  listFolders(): IndexedFolder[] {
    return this.readConfig().folders
  }

  listDocuments(): IndexedDocument[] {
    return this.readIndex().documents
  }

  getDocument(id: string): IndexedDocument | undefined {
    return this.readIndex().documents.find((document) => document.id === id)
  }

  addFolder(folderPath: string): IndexedFolder {
    if (typeof folderPath !== 'string' || !folderPath.trim()) {
      throw new Error('A folder path is required.')
    }
    const absolute = resolve(folderPath)
    if (absolute === parse(absolute).root) {
      throw new Error('Selecting a whole filesystem root is not allowed.')
    }
    let stats
    try {
      stats = statSync(absolute)
    } catch {
      throw new Error('The selected folder does not exist.')
    }
    if (!stats.isDirectory()) throw new Error('The selected path is not a folder.')

    const config = this.readConfig()
    const existing = config.folders.find((folder) => resolve(folder.path) === absolute)
    if (existing) return existing

    const folder: IndexedFolder = {
      id: randomUUID(),
      path: absolute,
      addedAt: new Date().toISOString(),
      documentCount: 0
    }
    config.folders.push(folder)
    this.configStore.write(config)

    const documents = this.indexFolder(folder)
    folder.documentCount = documents.length
    folder.lastIndexedAt = new Date().toISOString()
    this.persistFolderAndIndex(folder, documents)
    return folder
  }

  removeFolder(folderId: string): IndexedFolder[] {
    const config = this.readConfig()
    const folder = config.folders.find((item) => item.id === folderId)
    if (!folder) throw new Error('Indexed folder not found.')
    config.folders = config.folders.filter((item) => item.id !== folderId)
    this.configStore.write(config)
    const index = this.readIndex()
    index.documents = index.documents.filter((document) => document.folderId !== folderId)
    this.indexStore.write(index)
    return config.folders
  }

  reindex(folderId?: string): IndexedFolder[] {
    const config = this.readConfig()
    const targets = folderId
      ? config.folders.filter((folder) => folder.id === folderId)
      : config.folders
    if (folderId && targets.length === 0) throw new Error('Indexed folder not found.')

    const index = this.readIndex()
    let documents = index.documents
    for (const folder of targets) {
      const fresh = this.indexFolder(folder)
      documents = documents
        .filter((document) => document.folderId !== folder.id)
        .concat(fresh)
      folder.documentCount = fresh.length
      folder.lastIndexedAt = new Date().toISOString()
    }
    this.configStore.write(config)
    this.indexStore.write({ version: 1, documents })
    return config.folders
  }

  private persistFolderAndIndex(folder: IndexedFolder, fresh: IndexedDocument[]): void {
    const index = this.readIndex()
    const documents = index.documents
      .filter((document) => document.folderId !== folder.id)
      .concat(fresh)
    this.indexStore.write({ version: 1, documents })

    const config = this.readConfig()
    const nextFolders = config.folders.map((item) => (item.id === folder.id ? folder : item))
    this.configStore.write({ version: 1, folders: nextFolders })
  }

  private indexFolder(folder: IndexedFolder): IndexedDocument[] {
    const documents: IndexedDocument[] = []
    const root = resolve(folder.path)
    const indexedAt = new Date().toISOString()

    const walk = (dir: string, depth: number): void => {
      if (depth > MAX_DEPTH || documents.length >= MAX_FILES_PER_FOLDER) return
      let entries
      try {
        entries = readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (documents.length >= MAX_FILES_PER_FOLDER) return
        if (entry.name.startsWith('.')) continue
        if (entry.isSymbolicLink()) continue
        const fullPath = join(dir, entry.name)
        if (!isPathInside(root, fullPath)) continue
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue
          walk(fullPath, depth + 1)
          continue
        }
        if (!entry.isFile()) continue
        const ext = extname(entry.name).toLowerCase()
        if (!(SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) continue
        let stats
        try {
          stats = statSync(fullPath)
        } catch {
          continue
        }
        if (stats.size > MAX_FILE_BYTES) continue
        const text = this.readDocumentText(fullPath, ext)
        documents.push({
          id: randomUUID(),
          folderId: folder.id,
          path: fullPath,
          name: entry.name,
          ext,
          size: stats.size,
          mtimeMs: stats.mtimeMs,
          indexedAt,
          text,
          excerpt: makeSnippet(text, [])
        })
      }
    }

    walk(root, 0)
    return documents
  }

  private readDocumentText(filePath: string, ext: string): string {
    try {
      if (ext === '.pdf') {
        return this.pdfExtractor(readFileSync(filePath)).slice(0, MAX_TEXT_CHARS)
      }
      return readFileSync(filePath, 'utf8').slice(0, MAX_TEXT_CHARS)
    } catch {
      return ''
    }
  }

  search(query: string, limit = 25, now: Date = new Date()): SearchResponse {
    const parsed = parseQuery(query, now)
    const index = this.readIndex()
    const folders = new Set(this.readConfig().folders.map((folder) => folder.id))
    const safeLimit = Math.max(1, Math.min(limit, 100))
    const results: SearchResult[] = []

    for (const document of index.documents) {
      if (!folders.has(document.folderId)) continue
      if (parsed.extensions.length > 0 && !parsed.extensions.includes(document.ext)) continue
      if (parsed.dateFrom !== undefined && document.mtimeMs < parsed.dateFrom) continue
      if (parsed.dateTo !== undefined && document.mtimeMs >= parsed.dateTo) continue

      const nameLower = document.name.toLowerCase()
      const textLower = document.text.toLowerCase()
      const matchedTerms: string[] = []
      let score = 0

      for (const keyword of parsed.keywords) {
        const inName = countOccurrences(nameLower, keyword)
        const inText = countOccurrences(textLower, keyword)
        if (inName > 0 || inText > 0) matchedTerms.push(keyword)
        score += inName * 5 + Math.min(inText, 40)
      }

      if (parsed.keywords.length > 1) {
        const phrase = parsed.keywords.join(' ')
        if (nameLower.includes(phrase)) score += 10
        if (textLower.includes(phrase)) score += 6
      }

      if (parsed.keywords.length > 0 && score === 0) continue

      results.push({
        document,
        score,
        matchedTerms,
        snippet: makeSnippet(document.text, parsed.keywords)
      })
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return b.document.mtimeMs - a.document.mtimeMs
    })

    return {
      query,
      parsed: {
        extensions: parsed.extensions,
        ...(parsed.dateFrom !== undefined
          ? { dateFrom: new Date(parsed.dateFrom).toISOString() }
          : {}),
        ...(parsed.dateTo !== undefined ? { dateTo: new Date(parsed.dateTo).toISOString() } : {}),
        ...(parsed.dateLabel ? { dateLabel: parsed.dateLabel } : {}),
        keywords: parsed.keywords
      },
      results: results.slice(0, safeLimit),
      totalIndexed: index.documents.length
    }
  }

  /** Build the summarization prompt. Citations contain the real absolute path. */
  summarizeMessages(document: IndexedDocument): ChatMessage[] {
    const excerpt = (document.text || '').trim().slice(0, 8000)
    const content = excerpt
      ? `"""\n${excerpt}\n"""`
      : '(No text could be extracted from this file. Use only the file name and metadata.)'
    return [
      {
        role: 'system',
        content:
          'You are the SAMYAK OS document summarizer. Summarize only from the provided file content. Never invent facts. Always cite the absolute file path exactly as given. Keep the summary to 2 or 3 sentences. Start your answer with the citation on its own line in this exact form: [absolute-path]'
      },
      {
        role: 'user',
        content: `File name: ${basename(document.path)}\nAbsolute path: ${document.path}\nModified: ${new Date(
          document.mtimeMs
        ).toISOString()}\n\nContent:\n${content}\n\nTask: Summarize this document. Start with [${document.path}] on its own line.`
      }
    ]
  }
}
