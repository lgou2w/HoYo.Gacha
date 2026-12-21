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

export const WebviewVersion = {
  parse (str: string): number[] | null {
    if (typeof str !== 'string') {
      return null
    }

    const cleaned = str.trim().split(/[-+]/)[0]
    if (!cleaned) {
      return null
    }

    if (!/^\d+(\.\d+)*$/.test(cleaned)) {
      return null
    }

    const parts: number[] = []
    for (const p of cleaned.split('.')) {
      const n = Number(p)
      if (!Number.isSafeInteger(n) || n < 0) {
        return null
      }

      parts.push(n)
    }

    return parts
  },

  compare (a: number[] | null, b: number[] | null): -1 | 0 | 1 {
    if (a === null && b === null) {
      return 0
    } else if (a === null) {
      return -1
    } else if (b === null) {
      return 1
    }

    const len = Math.max(a.length, b.length)
    for (let i = 0; i < len; i++) {
      const x = a[i] ?? 0
      const y = b[i] ?? 0
      if (x > y) {
        return 1
      } else if (x < y) {
        return -1
      }
    }

    return 0
  },

  compareStr (aStr: string, bStr: string): -1 | 0 | 1 {
    const a = WebviewVersion.parse(aStr)
    const b = WebviewVersion.parse(bStr)
    return WebviewVersion.compare(a, b)
  },

  isAtLeast (v: string, min: string): boolean {
    const a = WebviewVersion.parse(v)
    const b = WebviewVersion.parse(min)
    return a !== null && b !== null
      && WebviewVersion.compare(a, b) >= 0
  },

  isLessThan (v: string, max: string): boolean {
    const a = WebviewVersion.parse(v)
    const b = WebviewVersion.parse(max)
    return a !== null && b !== null
      && WebviewVersion.compare(a, b) < 0
  },

  // Fluent UI style overlay scrollbars. Windows Only
  // Requires WebView2 Runtime version 125.0.2535.41 or higher, does nothing on older versions, see https://learn.microsoft.com/en-us/microsoft-edge/webview2/release-notes/?tabs=dotnetcsharp#10253541
  FluentOverlayMinVersion: '125.0.2535.41',

  isSupportedFluentOverlay (v: string): boolean {
    return WebviewVersion.isAtLeast(v, WebviewVersion.FluentOverlayMinVersion)
  },
} as const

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
