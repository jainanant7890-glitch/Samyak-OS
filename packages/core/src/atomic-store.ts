import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname } from 'node:path'

export interface AtomicStoreOptions<T> {
  /** Optional migration hook. Return the same object when no migration is needed. */
  migrate?: (data: unknown) => T
}

/**
 * Small JSON store with atomic writes (temp file + rename).
 * A corrupt file is preserved with a .corrupt-<timestamp> suffix and defaults are returned.
 * Versioned migrations run on read and are written back atomically when they change data.
 */
export class AtomicJsonStore<T> {
  constructor(
    private readonly filePath: string,
    private readonly makeDefault: () => T,
    private readonly options: AtomicStoreOptions<T> = {}
  ) {}

  read(): T {
    if (!existsSync(this.filePath)) {
      return this.makeDefault()
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (this.options.migrate) {
        const migrated = this.options.migrate(parsed)
        if (migrated !== parsed) {
          this.write(migrated)
          return migrated
        }
      }
      return parsed as T
    } catch {
      try {
        renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`)
      } catch {
        // The original file stays in place if the backup rename fails.
      }
      return this.makeDefault()
    }
  }

  write(value: T): void {
    const dir = dirname(this.filePath)
    mkdirSync(dir, { recursive: true })
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2)}.tmp`
    writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 })
    try {
      renameSync(tmp, this.filePath)
    } catch (error) {
      rmSync(tmp, { force: true })
      throw error
    }
  }
}
