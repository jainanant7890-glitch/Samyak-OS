import { AtomicJsonStore } from './atomic-store'
import {
  DEFAULT_PROVIDER_BASE_URL,
  DEFAULT_PROVIDER_MODEL,
  ProviderSettings,
  SettingsPatch
} from './api-types'

interface SettingsData {
  version: 2
  provider: ProviderSettings
  preferences: {
    launchAtLogin: boolean
  }
}

function defaultSettings(): SettingsData {
  return {
    version: 2,
    provider: {
      baseURL: DEFAULT_PROVIDER_BASE_URL,
      model: DEFAULT_PROVIDER_MODEL
    },
    preferences: {
      launchAtLogin: false
    }
  }
}

/** Migrates v1 settings (no preferences block) to v2. Other shapes fall back to defaults. */
function migrateSettings(raw: unknown): SettingsData {
  if (!raw || typeof raw !== 'object') return defaultSettings()
  const data = raw as {
    version?: number
    provider?: Partial<ProviderSettings>
    preferences?: Partial<SettingsData['preferences']>
  }
  if (data.version !== 1 && data.version !== 2) return defaultSettings()
  const defaults = defaultSettings()
  const provider = { ...defaults.provider, ...(data.provider ?? {}) }
  const migrated: SettingsData = {
    version: 2,
    provider: {
      baseURL: provider.baseURL || DEFAULT_PROVIDER_BASE_URL,
      model: provider.model || DEFAULT_PROVIDER_MODEL,
      ...(provider.fallbackBaseURL ? { fallbackBaseURL: provider.fallbackBaseURL } : {}),
      ...(provider.fallbackModel ? { fallbackModel: provider.fallbackModel } : {})
    },
    preferences: {
      launchAtLogin: data.preferences?.launchAtLogin === true
    }
  }
  if (data.version === 2 && data.preferences) return raw as SettingsData
  return migrated
}

function normalizeUrl(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a URL.`)
  const trimmed = value.trim()
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error(`${field} must be a valid URL.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${field} must use http or https.`)
  }
  if (trimmed.length > 300) throw new Error(`${field} is too long.`)
  return trimmed.replace(/\/+$/, '')
}

function normalizeModel(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`${field} must be text.`)
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`${field} cannot be empty.`)
  if (trimmed.length > 120) throw new Error(`${field} is too long.`)
  return trimmed
}

/** Provider settings contain no secrets. API keys are held separately by the secret store. */
export class SettingsStore {
  private readonly store: AtomicJsonStore<SettingsData>

  constructor(filePath: string) {
    this.store = new AtomicJsonStore<SettingsData>(filePath, defaultSettings, {
      migrate: (data) => {
        const parsed = data as { version?: number; preferences?: unknown }
        if (
          parsed &&
          parsed.version === 2 &&
          parsed.preferences &&
          typeof parsed.preferences === 'object'
        ) {
          return data as SettingsData
        }
        return migrateSettings(data)
      }
    })
  }

  private read(): SettingsData {
    const data = this.store.read()
    if (!data || data.version !== 2) return defaultSettings()
    return data
  }

  get(): ProviderSettings {
    const data = this.read()
    const provider = { ...defaultSettings().provider, ...(data.provider ?? {}) }
    return {
      baseURL: provider.baseURL || DEFAULT_PROVIDER_BASE_URL,
      model: provider.model || DEFAULT_PROVIDER_MODEL,
      ...(provider.fallbackBaseURL ? { fallbackBaseURL: provider.fallbackBaseURL } : {}),
      ...(provider.fallbackModel ? { fallbackModel: provider.fallbackModel } : {})
    }
  }

  getLaunchAtLogin(): boolean {
    return this.read().preferences?.launchAtLogin === true
  }

  setLaunchAtLogin(enabled: boolean): boolean {
    const data = this.read()
    data.preferences = { ...data.preferences, launchAtLogin: enabled === true }
    this.store.write(data)
    return data.preferences.launchAtLogin
  }

  update(patch: SettingsPatch): ProviderSettings {
    const data = this.read()
    const next: ProviderSettings = { ...this.get() }
    const providerPatch = patch?.provider ?? {}
    if (providerPatch.baseURL !== undefined) {
      next.baseURL = normalizeUrl(providerPatch.baseURL, 'Provider base URL')
    }
    if (providerPatch.model !== undefined) {
      next.model = normalizeModel(providerPatch.model, 'Model')
    }
    if (providerPatch.fallbackBaseURL !== undefined) {
      if (providerPatch.fallbackBaseURL === '') {
        delete next.fallbackBaseURL
      } else {
        next.fallbackBaseURL = normalizeUrl(
          providerPatch.fallbackBaseURL,
          'Fallback provider base URL'
        )
      }
    }
    if (providerPatch.fallbackModel !== undefined) {
      if (providerPatch.fallbackModel === '') {
        delete next.fallbackModel
      } else {
        next.fallbackModel = normalizeModel(providerPatch.fallbackModel, 'Fallback model')
      }
    }
    if (patch?.launchAtLogin !== undefined) {
      data.preferences = { ...data.preferences, launchAtLogin: patch.launchAtLogin === true }
    }
    this.store.write({ version: 2, provider: next, preferences: data.preferences })
    return next
  }
}
