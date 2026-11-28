import { createContext } from 'react'
import { Account, AccountBusiness, KeyofAccountBusiness } from '@/api/Account'
import { SaveOnConflict } from '@/routes/Gacha/api/business'
import { ConversionSummary, ExportReport, ExportableAccount, ImportReport, UigfVersion } from '@/routes/Gacha/api/conversion'

export enum ConversionMode {
  Import = 'Import',
  ExportSelected = 'ExportSelected',
  ExportCustomization = 'ExportCustomization',
}

/**
 * Visible steps only. There is deliberately **no** `Preparing` phase: parsing a
 * file is effectively instantaneous, and modelling it as a phase forced an
 * extra commit whose only effect was to swap panels / hide footer buttons —
 * i.e. the dialog appeared to twitch. Short operations now write nothing to
 * render state until they have a result.
 */
export enum ConversionPhase {
  Form = 'Form',
  Confirm = 'Confirm',
  Running = 'Running',
  Done = 'Done',
}

export enum ConversionFormat {
  ClassicUigf = 'ClassicUigf',
  ClassicSrgf = 'ClassicSrgf',
  Uigf = 'Uigf',
}

export const SupportedConversionModeFormats = {
  [AccountBusiness.GenshinImpact]: {
    [ConversionMode.Import]: [ConversionFormat.Uigf, ConversionFormat.ClassicUigf],
    [ConversionMode.ExportSelected]: [ConversionFormat.Uigf, ConversionFormat.ClassicUigf],
    [ConversionMode.ExportCustomization]: [ConversionFormat.Uigf],
  },
  [AccountBusiness.HonkaiStarRail]: {
    [ConversionMode.Import]: [ConversionFormat.Uigf, ConversionFormat.ClassicUigf],
    [ConversionMode.ExportSelected]: [ConversionFormat.Uigf, ConversionFormat.ClassicSrgf],
    [ConversionMode.ExportCustomization]: [ConversionFormat.Uigf],
  },
  [AccountBusiness.ZenlessZoneZero]: {
    [ConversionMode.Import]: [ConversionFormat.Uigf],
    [ConversionMode.ExportSelected]: [ConversionFormat.Uigf],
    [ConversionMode.ExportCustomization]: [ConversionFormat.Uigf],
  },
  [AccountBusiness.MiliastraWonderland]: {
    [ConversionMode.Import]: [ConversionFormat.Uigf],
    [ConversionMode.ExportSelected]: [ConversionFormat.Uigf],
    [ConversionMode.ExportCustomization]: [ConversionFormat.Uigf],
  },
} as const satisfies Record<AccountBusiness, Record<ConversionMode, ConversionFormat[]>>

export const SupportedConversionFormatVersions = {
  [ConversionFormat.ClassicUigf]: [
    UigfVersion.V3_0,
    UigfVersion.V2_4,
    UigfVersion.V2_3,
    UigfVersion.V2_2,
    UigfVersion.V2_1,
    UigfVersion.V2_0,
  ],
  [ConversionFormat.ClassicSrgf]: [
    UigfVersion.V1_0,
  ],
  [ConversionFormat.Uigf]: [
    UigfVersion.V4_2,
    UigfVersion.V4_1,
    UigfVersion.V4_0,
  ],
} as const satisfies Record<ConversionFormat, UigfVersion[]>

export interface ConversionState {
  phase: ConversionPhase
  error: string | null

  // FormData
  folderOrFilepath: string | null
  format: ConversionFormat
  uigfVersion: UigfVersion
  saveOnConflict: SaveOnConflict
  switchers: {
    pretty: boolean
    minimized: boolean
  }
  opener: boolean

  // Prepare & Confirm
  exportableAccounts: ExportableAccount[]
  summary: ConversionSummary | null
  accounts: Partial<Record<KeyofAccountBusiness, Record<Account['uid'], {
    checked: boolean
    lang: string
  }>>>

  // Result
  report: ImportReport | ExportReport | null
  progress: {
    current: number
    total: number
  } | null
}

export interface ConversionStateValue {
  business: AccountBusiness
  mode: ConversionMode
  /** The account the dialog was opened for; `null` when nothing is selected. */
  readonly selected: Account | null
  state: ConversionState
  updateState: (recipe: (draft: ConversionState) => void) => void
  actions: {
    next (): Promise<void>
    prev (): void
    close (): void
    submit (): Promise<void>
  }
  derived: {
    isStep2: boolean
    isBusy: boolean
    canNext: boolean
    canSubmit: boolean
  }
}

export const ConversionContext = createContext<ConversionStateValue | null>(null)
ConversionContext.displayName = 'ConversionContext'
