import { join } from 'node:path'
import {
  ActionGateway,
  ActivityLog,
  ConversationStore,
  MemoryStore,
  ProviderClient,
  SecondBrain,
  SettingsStore,
  endpointsFromSettings,
  type EncryptedSecretStore,
  type ProviderEndpoint,
  type StoragePaths
} from '@samyak/core'
import { createSecretStore, ensureStorageDirs, resolveStoragePaths } from './platform-runtime'

export interface Services {
  platform: NodeJS.Platform
  paths: StoragePaths
  settings: SettingsStore
  secrets: EncryptedSecretStore
  activity: ActivityLog
  memory: MemoryStore
  brain: SecondBrain
  gateway: ActionGateway
  provider: ProviderClient
  conversations: ConversationStore
}

export function createServices(): Services {
  const paths = resolveStoragePaths()
  ensureStorageDirs(paths)

  const settings = new SettingsStore(join(paths.configDir, 'settings.json'))
  const secrets = createSecretStore(join(paths.configDir, 'secret.bin'))
  const activity = new ActivityLog(join(paths.stateDir, 'activity.json'))
  const memory = new MemoryStore(join(paths.dataDir, 'memory.json'))
  const conversations = new ConversationStore(join(paths.dataDir, 'conversations.json'))
  const brain = new SecondBrain(
    join(paths.configDir, 'brain.json'),
    join(paths.dataDir, 'brain-index.json')
  )
  const gateway = new ActionGateway(
    brain,
    activity,
    join(paths.stateDir, 'plans.json'),
    join(paths.stateDir, 'journal.json')
  )
  const endpoints = (): ProviderEndpoint[] =>
    endpointsFromSettings(settings.get(), secrets.getApiKey())
  const provider = new ProviderClient(endpoints, {
    logger: (message) => {
      activity.add('provider.log', message)
    }
  })

  return {
    platform: process.platform,
    paths,
    settings,
    secrets,
    activity,
    memory,
    brain,
    gateway,
    provider,
    conversations
  }
}
