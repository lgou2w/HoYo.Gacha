import { Account, AccountBusiness, KnownAccountProperties } from '@/api/Account'
import { GachaRecord } from '@/api/GachaRecord'

export enum UigfVersion {
  V1_0 = 'v1.0',
  V2_0 = 'v2.0',
  V2_1 = 'v2.1',
  V2_2 = 'v2.2',
  V2_3 = 'v2.3',
  V2_4 = 'v2.4',
  V3_0 = 'v3.0',
  V4_0 = 'v4.0',
  V4_1 = 'v4.1',
  V4_2 = 'v4.2',
}

export interface AccountSummary {
  business: AccountBusiness
  uid: Account['uid']
  count: number
  lang: GachaRecord<AccountBusiness>['lang'] | null
  timezone: number
  /** Newest item time in the project, RFC 3339; `null` when the list is empty. */
  lastTime: string | null
}

export interface ConversionSummary {
  version: UigfVersion
  exportApp: string | null
  exportTimestamp: number | null
  accounts: AccountSummary[]
}

export interface ImportSelection {
  businesses: Record<AccountBusiness, Account['uid'][]>
  fallbackLang: GachaRecord<AccountBusiness>['lang']
}

export enum SkipReason {
  MissingInFile = 'missingInFile',
}

export interface AccountImportReport {
  business: AccountBusiness
  uid: Account['uid']
  imported: number
}

export interface SkippedAccount {
  business: AccountBusiness
  uid: Account['uid']
  reason: SkipReason
}

export interface ImportReport {
  totalImported: number
  totalSkipped: number
  totalChanges: number
  perAccounts: AccountImportReport[]
  skippedAccounts: SkippedAccount[]
}

export type ImportProgress
  = | { phase: 'saving', current: number, total: number }
    | { phase: 'done' }

export interface ExportableAccount {
  business: AccountBusiness
  uid: Account['uid']
  displayName?: KnownAccountProperties['displayName']
  recordCount: number
  lastTime: string | null
  lastLang: GachaRecord<AccountBusiness>['lang']
}

export interface UigfExportPlan {
  version:
    | UigfVersion.V4_2
    | UigfVersion.V4_1
    | UigfVersion.V4_0
  accounts: Partial<Record<AccountBusiness, Record<Account['uid'], GachaRecord<AccountBusiness>['lang']>>>
  exportTime: string
  pretty?: boolean | null
  minimized?: boolean | null
}

export interface ExportedAccount {
  business: AccountBusiness
  uid: Account['uid']
  count: number
}

export interface ExportReport {
  path: string
  exported: ExportedAccount[]
}

export interface ClassicUigfReaderOptions {
  uid: Account['uid']
  lang: GachaRecord<AccountBusiness>['lang']
}

export interface ClassicSrgfReaderOptions {
  uid: Account['uid']
}

export interface ClassicUigfWriterOptions {
  uigfVersion:
    | UigfVersion.V2_0 | UigfVersion.V2_1 | UigfVersion.V2_2
    | UigfVersion.V2_3 | UigfVersion.V2_4 | UigfVersion.V3_0
  uid: Account['uid']
  lang: GachaRecord<AccountBusiness>['lang']
  exportTime: string
  pretty?: boolean | null
}

export interface ClassicSrgfWriterOptions {
  srgfVersion: UigfVersion.V1_0
  uid: Account['uid']
  lang: GachaRecord<AccountBusiness>['lang']
  exportTime: string
  pretty?: boolean | null
}

export type ConversionReaderFactory
  = | { ClassicUigf: ClassicUigfReaderOptions }
    | { ClassicSrgf: ClassicSrgfReaderOptions }

export type ConversionWriterFactory
  = | { ClassicUigf: ClassicUigfWriterOptions }
    | { ClassicSrgf: ClassicSrgfWriterOptions }
