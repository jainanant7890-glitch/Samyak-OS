/** Natural-language query parsing for Second Brain search. Pure functions only. */

export interface ParsedQuery {
  extensions: string[]
  dateFrom?: number
  dateTo?: number
  dateLabel?: string
  keywords: string[]
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december'
]

const STOPWORDS = new Set([
  'find',
  'show',
  'list',
  'get',
  'give',
  'me',
  'my',
  'our',
  'all',
  'the',
  'a',
  'an',
  'from',
  'of',
  'about',
  'on',
  'in',
  'for',
  'with',
  'and',
  'or',
  'to',
  'please',
  'summarize',
  'summarise',
  'summary',
  'each',
  'them',
  'it',
  'its',
  'that',
  'these',
  'those',
  'how',
  'suggest',
  'organize',
  'organise',
  'folder',
  'files',
  'file',
  'documents',
  'document',
  'docs',
  'doc',
  'last',
  'this',
  'month',
  'months',
  'week',
  'weeks',
  'day',
  'days',
  'year',
  'years',
  'today',
  'yesterday',
  'recent',
  'recently',
  'new',
  'newest',
  'real',
  'linux',
  'path',
  'paths',
  'absolute'
])

const EXTENSION_WORDS: Record<string, string> = {
  pdf: '.pdf',
  pdfs: '.pdf',
  txt: '.txt',
  text: '.txt',
  markdown: '.md',
  md: '.md',
  rst: '.rst',
  tex: '.tex',
  latex: '.tex',
  csv: '.csv'
}

function dayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

/**
 * Parses a query such as "Find my PDFs from last month about computer science".
 * "last month" means the previous full calendar month (in local time).
 * dateFrom is inclusive and dateTo is exclusive.
 */
export function parseQuery(raw: string, now: Date = new Date()): ParsedQuery {
  let text = ` ${raw.toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9\s.+-]/g, ' ')} `
  text = text.replace(/\s+/g, ' ')

  const extensions = new Set<string>()
  for (const [word, ext] of Object.entries(EXTENSION_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(text)) extensions.add(ext)
  }

  let dateFrom: number | undefined
  let dateTo: number | undefined
  let dateLabel: string | undefined

  const setRange = (from: Date, to: Date, label: string): void => {
    if (dateFrom !== undefined) return
    dateFrom = from.getTime()
    dateTo = to.getTime()
    dateLabel = label
  }

  const consume = (pattern: RegExp): void => {
    text = text.replace(pattern, ' ')
  }

  if (/\blast month\b/.test(text)) {
    const from = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const to = new Date(now.getFullYear(), now.getMonth(), 1)
    setRange(from, to, 'last month')
    consume(/\blast month\b/g)
  } else if (/\bthis month\b/.test(text)) {
    const from = new Date(now.getFullYear(), now.getMonth(), 1)
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    setRange(from, to, 'this month')
    consume(/\bthis month\b/g)
  } else if (/\blast year\b/.test(text)) {
    const from = new Date(now.getFullYear() - 1, 0, 1)
    const to = new Date(now.getFullYear(), 0, 1)
    setRange(from, to, 'last year')
    consume(/\blast year\b/g)
  } else if (/\bthis year\b/.test(text)) {
    const from = new Date(now.getFullYear(), 0, 1)
    const to = new Date(now.getFullYear() + 1, 0, 1)
    setRange(from, to, 'this year')
    consume(/\bthis year\b/g)
  } else if (/\blast week\b/.test(text)) {
    const today = dayStart(now)
    setRange(addDays(today, -6), addDays(today, 1), 'last 7 days')
    consume(/\blast week\b/g)
  } else if (/\byesterday\b/.test(text)) {
    const today = dayStart(now)
    setRange(addDays(today, -1), today, 'yesterday')
    consume(/\byesterday\b/g)
  } else if (/\btoday\b/.test(text)) {
    const today = dayStart(now)
    setRange(today, addDays(today, 1), 'today')
    consume(/\btoday\b/g)
  }

  const lastDays = /\blast (\d{1,3}) days?\b/.exec(text)
  if (lastDays && dateFrom === undefined) {
    const days = Math.max(1, Math.min(366, Number(lastDays[1])))
    const today = dayStart(now)
    setRange(addDays(today, -(days - 1)), addDays(today, 1), `last ${days} days`)
    consume(/\blast \d{1,3} days?\b/g)
  }

  if (dateFrom === undefined) {
    for (let index = 0; index < MONTHS.length; index += 1) {
      const monthName = MONTHS[index]
      const monthMatch = new RegExp(`\\b${monthName}\\b(?:\\s+(\\d{4}))?`).exec(text)
      if (!monthMatch) continue
      let year = monthMatch[1] ? Number(monthMatch[1]) : now.getFullYear()
      if (!monthMatch[1]) {
        const candidate = new Date(year, index, 1)
        if (candidate.getTime() > now.getTime()) year -= 1
      }
      const from = new Date(year, index, 1)
      const to = new Date(year, index + 1, 1)
      setRange(from, to, `${String(monthName)} ${year}`)
      consume(new RegExp(`\\b${monthName}\\b(?:\\s+\\d{4})?`, 'g'))
      break
    }
  }

  const keywords: string[] = []
  for (const token of text.split(' ')) {
    const word = token.replace(/^\.+|\.+$/g, '').replace(/[+-]/g, '')
    if (!word || word.length < 2) continue
    if (/^\d+$/.test(word)) continue
    if (STOPWORDS.has(word)) continue
    if ((EXTENSION_WORDS[word] ?? '') !== '') continue
    if (MONTHS.includes(word)) continue
    if (!keywords.includes(word)) keywords.push(word)
  }

  return {
    extensions: [...extensions],
    ...(dateFrom !== undefined ? { dateFrom, dateTo } : {}),
    ...(dateLabel ? { dateLabel } : {}),
    keywords
  }
}
