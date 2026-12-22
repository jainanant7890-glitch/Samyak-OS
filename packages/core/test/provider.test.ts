import { describe, expect, it } from 'vitest'
import { ProviderClient, endpointsFromSettings, type ProviderStreamEvent } from '../src/provider'
import { sseResponse } from './helpers'

const messages = [{ role: 'user' as const, content: 'Hello' }]

describe('ProviderClient', () => {
  it('streams OpenAI-compatible SSE chunks and reports deltas', async () => {
    const requests: Array<{ url: string; auth?: string; body: unknown }> = []
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      requests.push({ url: String(url), auth: headers.Authorization, body: JSON.parse(String(init?.body)) })
      return sseResponse(['Hello', ' ', 'SAMYAK'])
    }) as typeof fetch

    const client = new ProviderClient(
      () => [{ baseURL: 'http://127.0.0.1:9999/v1/', model: 'test-model', apiKey: 'sk-test-secret-key-123' }],
      { fetchImpl: fakeFetch }
    )
    const events: ProviderStreamEvent[] = []
    const result = await client.streamChat(messages, (event) => events.push(event))

    expect(result.content).toBe('Hello SAMYAK')
    expect(result.model).toBe('test-model')
    expect(result.providerIndex).toBe(0)
    expect(result.fallbackUsed).toBe(false)
    expect(events.filter((event) => event.type === 'delta').map((event) => (event as { text: string }).text)).toEqual([
      'Hello',
      ' ',
      'SAMYAK'
    ])
    expect(requests[0].url).toBe('http://127.0.0.1:9999/v1/chat/completions')
    expect(requests[0].auth).toBe('Bearer sk-test-secret-key-123')
    expect((requests[0].body as { stream: boolean }).stream).toBe(true)
  })

  it('falls back to the second endpoint and logs the fallback without leaking keys', async () => {
    let calls = 0
    const fakeFetch = (async () => {
      calls += 1
      if (calls === 1) return new Response('upstream unavailable', { status: 503, statusText: 'Unavailable' })
      return sseResponse(['From ', 'fallback'])
    }) as typeof fetch

    const logs: string[] = []
    const client = new ProviderClient(
      () => [
        { baseURL: 'https://primary.invalid/v1', model: 'primary-model', apiKey: 'sk-primary-secret-99999' },
        { baseURL: 'https://fallback.invalid/v1', model: 'fallback-model', apiKey: 'sk-fallback-secret-88888' }
      ],
      { fetchImpl: fakeFetch, logger: (line) => logs.push(line) }
    )

    const result = await client.streamChat(messages, () => undefined)
    expect(result.content).toBe('From fallback')
    expect(result.providerIndex).toBe(1)
    expect(result.fallbackUsed).toBe(true)
    expect(logs.some((line) => line.includes('Trying fallback provider 2/2'))).toBe(true)
    expect(logs.join(' ')).not.toContain('sk-primary-secret')
    expect(logs.join(' ')).not.toContain('sk-fallback-secret')
  })

  it('accepts non-streaming JSON responses and reports all-failed errors', async () => {
    const jsonFetch = (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'Full answer' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })) as typeof fetch
    const client = new ProviderClient(
      () => [{ baseURL: 'https://example.invalid/v1', model: 'm' }],
      { fetchImpl: jsonFetch }
    )
    const result = await client.streamChat(messages, () => undefined)
    expect(result.content).toBe('Full answer')

    const failingFetch = (async () => new Response('nope', { status: 401, statusText: 'Unauthorized' })) as typeof fetch
    const failing = new ProviderClient(
      () => [{ baseURL: 'https://example.invalid/v1', model: 'm', apiKey: 'sk-secret-should-not-appear' }],
      { fetchImpl: failingFetch }
    )
    await expect(failing.streamChat(messages, () => undefined)).rejects.toThrow(/HTTP 401/)
    await expect(failing.streamChat(messages, () => undefined)).rejects.not.toThrow(/sk-secret-should-not-appear/)
  })

  it('builds primary and optional fallback endpoints from settings', () => {
    expect(
      endpointsFromSettings({ baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1' }, null)
    ).toHaveLength(1)
    const both = endpointsFromSettings(
      {
        baseURL: 'https://api.example.com/v1',
        model: 'primary',
        fallbackBaseURL: 'http://127.0.0.1:11434/v1',
        fallbackModel: 'llama3.1'
      },
      'sk-key-12345678'
    )
    expect(both).toHaveLength(2)
    expect(both[1].baseURL).toBe('http://127.0.0.1:11434/v1')
    expect(both.every((endpoint) => endpoint.apiKey === 'sk-key-12345678')).toBe(true)
  })
})
