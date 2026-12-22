import { randomUUID } from 'node:crypto'
import { AtomicJsonStore } from './atomic-store'
import { ChatMessage, Conversation } from './api-types'

interface ConversationData {
  version: 1
  conversations: Conversation[]
}

const MAX_CONVERSATIONS = 100
const MAX_MESSAGES = 200

function makeTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Conversation'
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean
}

/** Local conversation history for the Board's AI / Conversations view. */
export class ConversationStore {
  private readonly store: AtomicJsonStore<ConversationData>

  constructor(filePath: string) {
    this.store = new AtomicJsonStore<ConversationData>(filePath, () => ({
      version: 1,
      conversations: []
    }))
  }

  private read(): ConversationData {
    const data = this.store.read()
    if (!data || data.version !== 1 || !Array.isArray(data.conversations)) {
      return { version: 1, conversations: [] }
    }
    return data
  }

  private write(data: ConversationData): void {
    this.store.write({ version: 1, conversations: data.conversations.slice(-MAX_CONVERSATIONS) })
  }

  list(): Conversation[] {
    return [...this.read().conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  start(userText: string): Conversation {
    const now = new Date().toISOString()
    const conversation: Conversation = {
      id: randomUUID(),
      title: makeTitle(userText),
      createdAt: now,
      updatedAt: now,
      messages: [{ role: 'user', content: userText.slice(0, 20000) }]
    }
    const data = this.read()
    data.conversations.push(conversation)
    this.write(data)
    return conversation
  }

  append(conversationId: string, message: ChatMessage): Conversation | undefined {
    const data = this.read()
    const conversation = data.conversations.find((item) => item.id === conversationId)
    if (!conversation) return undefined
    conversation.messages.push({
      role: message.role,
      content: message.content.slice(0, 40000)
    })
    conversation.messages = conversation.messages.slice(-MAX_MESSAGES)
    conversation.updatedAt = new Date().toISOString()
    this.write(data)
    return conversation
  }

  remove(id: string): boolean {
    const data = this.read()
    const before = data.conversations.length
    data.conversations = data.conversations.filter((item) => item.id !== id)
    if (data.conversations.length === before) return false
    this.write(data)
    return true
  }

  clearAll(confirm: boolean): number {
    if (confirm !== true) throw new Error('Clearing conversations requires explicit confirmation.')
    const data = this.read()
    const count = data.conversations.length
    data.conversations = []
    this.write(data)
    return count
  }
}
