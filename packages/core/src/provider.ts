import { ChatMessage, ProviderSettings } from './api-types'

export interface ProviderEndpoint {
  baseURL: string
  model: string
  apiKey?: string
  label?: string
}

export type ProviderStreamEvent =
  | { type: 'start'; providerIndex: number; model: string; baseURL: string; fallbackUsed: boolean }
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      content: string
      providerIndex: number
      model: string
      fallbackUsed: boolean
    }

export interface ProviderStreamResult {
  content: string
  model: string
  providerIndex: number
  fallbackUsed: boolean
}

export class ProviderError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderError'
  }
}

function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 400)
}

function extractDelta(json: unknown): string {
  const data = json as {
    error?: { message?: string } | string
    choices?: Array<{
      delta?: { content?: string | null }
      message?: { content?: string | null }
      text?: string
    }>
  }
  if (data?.error) {
    const message = typeof data.error === 'string' ? data.error : data.error.message
    throw new Error(message ? `Provider error: ${message}` : 'Provider returned an error.')
  }
  const choice = data?.choices?.[0]
  const delta = choice?.delta?.content ?? choice?.message?.content ?? choice?.text ?? ''
  return typeof delta === 'string' ? delta : ''
}

export function endpointsFromSettings(
  provider: ProviderSettings,
  apiKey: string | null
): ProviderEndpoint[] {
  const endpoints: ProviderEndpoint[] = [
    {
      baseURL: provider.baseURL,
      model: provider.model,
      ...(apiKey ? { apiKey } : {}),
      label: 'primary'
    }
  ]
  if (provider.fallbackBaseURL && provider.fallbackModel) {
    endpoints.push({
      baseURL: provider.fallbackBaseURL,
      model: provider.fallbackModel,
      ...(apiKey ? { apiKey } : {}),
      label: 'fallback'
    })
  }
  return endpoints
}

/**
 * OpenAI-compatible chat client with SSE streaming and a simple ordered fallback.
 * Fallback attempts are logged through the injected logger; keys are never logged.
 */
export class ProviderClient {
  private readonly fetchImpl: typeof fetch
  private readonly logger: (message: string) => void
  private readonly timeoutMs: number

  constructor(
    private readonly getEndpoints: () => ProviderEndpoint[],
    options: { fetchImpl?: typeof fetch; logger?: (message: string) => void; timeoutMs?: number } = {}
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.logger = options.logger ?? (() => undefined)
    this.timeoutMs = options.timeoutMs ?? 120_000
  }

  async streamChat(
    messages: ChatMessage[],
    onEvent: (event: ProviderStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<ProviderStreamResult> {
    const endpoints = this.getEndpoints().filter(
      (endpoint) => endpoint.baseURL && endpoint.model
    )
    if (endpoints.length === 0) {
      throw new ProviderError('No AI provider is configured. Open Board settings to add one.')
    }

    let lastError: unknown
    for (let index = 0; index < endpoints.length; index += 1) {
      const endpoint = endpoints[index]
      try {
        return await this.callEndpoint(endpoint, index, endpoints.length, messages, onEvent, signal)
      } catch (error) {
        lastError = error
        if (signal?.aborted) break
        const message = sanitizeError(error)
        this.logger(`Provider ${index + 1}/${endpoints.length} (${endpoint.model}) failed: ${message}`)
        if (index < endpoints.length - 1) {
          this.logger(
            `Trying fallback provider ${index + 2}/${endpoints.length} (${endpoints[index + 1].model}).`
          )
        }
      }
    }
    throw new ProviderError(`AI provider request failed: ${sanitizeError(lastError)}`)
  }

  private async callEndpoint(
    endpoint: ProviderEndpoint,
    index: number,
    total: number,
    messages: ChatMessage[],
    onEvent: (event: ProviderStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<ProviderStreamResult> {
    const url = `${endpoint.baseURL.replace(/\/+$/, '')}/chat/completions`
    let parsedUrl: URL
    try {
      parsedUrl = new URL(url)
    } catch {
      throw new Error('Provider base URL is not valid.')
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('Provider base URL must use http or https.')
    }

    const timeoutSignal = AbortSignal.timeout(this.timeoutMs)
    const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (endpoint.apiKey) headers.Authorization = `Bearer ${endpoint.apiKey}`

    const fallbackUsed = index > 0
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: endpoint.model,
        messages,
        stream: true,
        temperature: 0.2
      }),
      signal: combinedSignal
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim())
    }

    onEvent({
      type: 'start',
      providerIndex: index,
      model: endpoint.model,
      baseURL: endpoint.baseURL,
      fallbackUsed
    })

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()

    if (contentType.includes('application/json')) {
      const json = await response.json()
      const content = extractDelta(json)
      if (!content) throw new Error('Provider returned an empty response.')
      onEvent({ type: 'delta', text: content })
      onEvent({
        type: 'done',
        content,
        providerIndex: index,
        model: endpoint.model,
        fallbackUsed
      })
      return { content, model: endpoint.model, providerIndex: index, fallbackUsed }
    }

    if (!response.body) throw new Error('Provider returned no response body.')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let streamDone = false

    const processLine = (line: string): void => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith(':')) return
      if (!trimmed.startsWith('data:')) return
      const payload = trimmed.slice(5).trim()
      if (!payload || payload === '[DONE]') {
        if (payload === '[DONE]') streamDone = true
        return
      }
      let json: unknown
      try {
        json = JSON.parse(payload)
      } catch {
        return
      }
      const delta = extractDelta(json)
      if (delta) {
        content += delta
        onEvent({ type: 'delta', text: delta })
      }
    }

    while (!streamDone) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '')
        buffer = buffer.slice(newline + 1)
        processLine(line)
        if (streamDone) break
        newline = buffer.indexOf('\n')
      }
    }
    if (!streamDone && buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) processLine(line)
    }
    try {
      await reader.cancel()
    } catch {
      // The stream is already closed.
    }

    if (!content) throw new Error('Provider returned an empty stream.')
    onEvent({
      type: 'done',
      content,
      providerIndex: index,
      model: endpoint.model,
      fallbackUsed
    })
    this.logger(
      `Stream complete from provider ${index + 1}/${total} (${endpoint.model})${
        fallbackUsed ? ' via fallback' : ''
      }.`
    )
    return { content, model: endpoint.model, providerIndex: index, fallbackUsed }
  }
}
