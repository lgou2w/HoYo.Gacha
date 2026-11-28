import { declareCommand } from './command'

export interface Environment {
  app: {
    id: string
    name: string
    pkgName: string
    version: string
  }
  cwd: string
  locale: string
  tauriVersion: string
  webviewVersion: string
  osInfo: {
    edition: string
    architecture: string
  }
  windowsVersion: string
  isWindows11: boolean
}

export interface PickFileArgs extends Record<string, unknown> {
  title?: string | null
  directory?: string | null
  /** [name, extension[]] */
  filters?: [string, string[]][]
}

export interface PickFolderArgs extends Record<string, unknown> {
  title?: string | null
  directory?: string | null
}

// commands
export const AppCommands = {
  locale:
    declareCommand<undefined, string>('locale', { once: true }),

  environment:
    declareCommand<undefined, Environment>('environment', { once: true }),

  systemFonts:
    declareCommand<undefined, string[]>('system_fonts', { once: true }),

  createAppLnk:
    declareCommand<undefined>('create_app_lnk'),

  openDatabaseFolder:
    declareCommand<undefined>('open_database_folder'),

  /**
   * Open the system file explorer at `path`, selecting it when possible.
   * Uses `explorer /select,` on the backend, so both files and directories are
   * revealed inside their parent folder.
   */
  revealInExplorer:
    declareCommand<{ path: string }>('reveal_in_explorer'),

  pickFile:
    declareCommand<PickFileArgs, string | null>('pick_file'),

  pickFolder:
    declareCommand<PickFolderArgs, string | null>('pick_folder'),
} as const

Object.freeze(AppCommands)

declare global {
  /**
   * @deprecated For devtools only, do not use in code.
   */
  var __APP_COMMANDS__: typeof AppCommands
}

if (!globalThis.__APP_COMMANDS__) {
  globalThis.__APP_COMMANDS__ = AppCommands
}
