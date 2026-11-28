import { Account, AccountBusiness } from '@/api/Account'
import { GachaRecord } from '@/api/GachaRecord'
import { AppError, AppErrorOfKind, DatabaseError, NativeIoError, isAppError, isAppErrorOfKind } from '@/api/error'
import { UigfVersion } from './conversion'

export const NamedDataFolderLocateError = 'DataFolderLocateError' as const
export type NamedDataFolderLocateError = typeof NamedDataFolderLocateError

export enum DataFolderLocateErrorKind {
  UnityLogNotFound = 'UnityLogNotFound',
  OpenUnityLog = 'OpenUnityLog',
  Invalid = 'Invalid',
  Vacant = 'Vacant',
}

export type DataFolderLocateError = AppError<
  NamedDataFolderLocateError,
  | {
    kind: DataFolderLocateErrorKind.UnityLogNotFound
    path: string
  }
  | {
    kind: DataFolderLocateErrorKind.OpenUnityLog
    path: string
    cause: NativeIoError
  }
  | {
    kind: DataFolderLocateErrorKind.Invalid
  }
  | {
    kind: DataFolderLocateErrorKind.Vacant
  }
>

export function isDataFolderLocateError (error: unknown): error is DataFolderLocateError {
  return isAppError(error)
    && error.name === NamedDataFolderLocateError
}

export const NamedGachaUrlFindError = 'GachaUrlFindError' as const
export type NamedGachaUrlFindError = typeof NamedGachaUrlFindError

export enum GachaUrlFindErrorKind {
  OpenDiskCache = 'OpenDiskCache',
  ReadDiskCache = 'ReadDiskCache',
  OpenWebcaches = 'OpenWebcaches',
  EmptyWebCaches = 'EmptyWebCaches',
}

export type GachaUrlFindError = AppError<
  NamedGachaUrlFindError,
  | {
    kind:
      | GachaUrlFindErrorKind.OpenDiskCache
      | GachaUrlFindErrorKind.ReadDiskCache
      | GachaUrlFindErrorKind.OpenWebcaches
    cause: NativeIoError
  }
  | {
    kind: GachaUrlFindErrorKind.EmptyWebCaches
  }
>

export function isGachaUrlFindError (error: unknown): error is GachaUrlFindError {
  return isAppError(error)
    && error.name === NamedGachaUrlFindError
}

export const NamedGachaUrlParseError = 'GachaUrlParseError' as const
export type NamedGachaUrlParseError = typeof NamedGachaUrlParseError

export enum GachaUrlParseErrorKind {
  Invalid = 'Invalid',
  MissingParam = 'MissingParam',
  UnsupportedGamebiz = 'UnsupportedGamebiz',
}

export type GachaUrlParseError = AppError<
  NamedGachaUrlParseError,
  | {
    kind: GachaUrlParseErrorKind.Invalid
  }
  | {
    kind: GachaUrlParseErrorKind.MissingParam
    name: string
  }
  | {
    kind: GachaUrlParseErrorKind.UnsupportedGamebiz
    value: string
  }
>

export function isGachaUrlParseError (error: unknown): error is GachaUrlParseError {
  return isAppError(error)
    && error.name === NamedGachaUrlParseError
}

export const NamedGachaUrlRequestError = 'GachaUrlRequestError' as const
export type NamedGachaUrlRequestError = typeof NamedGachaUrlRequestError

export enum GachaUrlRequestErrorKind {
  UnsupportedEndpoint = 'UnsupportedEndpoint',
  Reqwest = 'Reqwest',
  AuthkeyTimeout = 'AuthkeyTimeout',
  VisitTooFrequently = 'VisitTooFrequently',
  UnexpectedResponse = 'UnexpectedResponse',
  ReachedMaxAttempts = 'ReachedMaxAttempts',
}

export type GachaUrlRequestError = AppError<
  NamedGachaUrlRequestError,
  | {
    kind: GachaUrlRequestErrorKind.UnsupportedEndpoint
    gamebiz: string
    endpoint: string
  }
  | {
    kind: GachaUrlRequestErrorKind.Reqwest
    cause: string
  }
  | {
    kind: GachaUrlRequestErrorKind.AuthkeyTimeout
  }
  | {
    kind: GachaUrlRequestErrorKind.VisitTooFrequently
  }
  | {
    kind: GachaUrlRequestErrorKind.UnexpectedResponse
    retcode: number
    message: string
  }
  | {
    kind: GachaUrlRequestErrorKind.ReachedMaxAttempts
  }
>

export function isGachaUrlRequestError (error: unknown): error is GachaUrlRequestError {
  return isAppError(error)
    && error.name === NamedGachaUrlRequestError
}

export function isGachaUrlAuthkeyTimeout (
  error: unknown,
): error is AppErrorOfKind<
  GachaUrlRequestError,
  GachaUrlRequestErrorKind.AuthkeyTimeout
> {
  return isAppErrorOfKind(
    error,
    NamedGachaUrlRequestError,
    GachaUrlRequestErrorKind.AuthkeyTimeout,
  )
}

export const NamedGachaUrlValidationError = 'GachaUrlValidationError' as const
export type NamedGachaUrlValidationError = typeof NamedGachaUrlValidationError

export enum GachaUrlValidationErrorKind {
  InconsistentGamebiz = 'InconsistentGamebiz',
  EmptyData = 'EmptyData',
  NotFound = 'NotFound',
  InconsistentUid = 'InconsistentUid',
}

export type GachaUrlValidationError = AppError<
  NamedGachaUrlValidationError,
  | {
    kind: GachaUrlValidationErrorKind.InconsistentGamebiz
    expected: string
    actual: string
    region?: string | null
  }
  | {
    kind: GachaUrlValidationErrorKind.EmptyData
  }
  | {
    kind: GachaUrlValidationErrorKind.NotFound
  }
  | {
    kind: GachaUrlValidationErrorKind.InconsistentUid
    expected: Account['uid']
    actuals: Account['uid'][]
  }
>

export function isGachaUrlValidationError (error: unknown): error is GachaUrlValidationError {
  return isAppError(error)
    && error.name === NamedGachaUrlValidationError
}

export function isGachaUrlInconsistentUid (
  error: unknown,
): error is AppErrorOfKind<
  GachaUrlValidationError,
  GachaUrlValidationErrorKind.InconsistentUid
> {
  return isAppErrorOfKind(
    error,
    NamedGachaUrlValidationError,
    GachaUrlValidationErrorKind.InconsistentUid,
  )
}

// See: tauri/src/business/url.rs
export type GachaUrlError
  = | GachaUrlFindError
    | GachaUrlParseError
    | GachaUrlRequestError
    | GachaUrlValidationError

export const NamedGachaFetchError = 'GachaFetchError'
export type NamedGachaFetchError = typeof NamedGachaFetchError

export enum GachaFetchErrorKind {
  InvalidUid = 'InvalidUid',
  InconsistentUid = 'InconsistentUid',
  Metadata = 'Metadata',
}

export type GachaFetchError
  = | GachaUrlParseError
    | GachaUrlRequestError
    | DatabaseError
    | AppError<
      NamedGachaFetchError,
      | {
        kind: GachaFetchErrorKind.InvalidUid
        business: AccountBusiness
        value: Account['uid']
      }
      | {
        kind: GachaFetchErrorKind.InconsistentUid
        expected: Account['uid']
        actual: Account['uid']
      }
      | {
        kind: GachaFetchErrorKind.Metadata
        business: AccountBusiness
        lang: string
        itemName: string
      }
    >

export function isGachaFetchError (error: unknown): error is GachaFetchError {
  return isAppError(error)
    && error.name === NamedGachaFetchError
}

export const NamedUigfError = 'UigfError' as const
export type NamedUigfError = typeof NamedUigfError

export enum UigfErrorKind {
  UnsupportedVersion = 'UnsupportedVersion',
  InvalidUid = 'InvalidUid',
  MappingGachaType = 'MappingGachaType',
  MetadataLocale = 'MetadataLocale',
  MetadataItem = 'MetadataItem',
  CreateOutput = 'CreateOutput',
  Serialize = 'Serialize',
  OpenInput = 'OpenInput',
  ReadInput = 'ReadInput',
  Deserialize = 'Deserialize',
  InvalidVersion = 'InvalidVersion',
  InconsistentUid = 'InconsistentUid',
  RequiredField = 'RequiredField',
  EmptySelection = 'EmptySelection',
  VacantAccount = 'VacantAccount',
}

export type UigfError = AppError<NamedUigfError,
  | { kind: UigfErrorKind.UnsupportedVersion, actual: UigfVersion, expected: UigfVersion[] }
  | { kind: UigfErrorKind.InvalidUid, business: AccountBusiness, value: Account['uid'] }
  | { kind: UigfErrorKind.MappingGachaType, value: number, cursor: number }
  | { kind: UigfErrorKind.MetadataLocale, business: AccountBusiness, lang: GachaRecord<AccountBusiness>['lang'] }
  | { kind: UigfErrorKind.MetadataItem, business: AccountBusiness, lang: GachaRecord<AccountBusiness>['lang'], field: string, value: string, cursor: number }
  | { kind: UigfErrorKind.CreateOutput, path: string, cause: NativeIoError }
  | { kind: UigfErrorKind.Serialize, cause: string }
  | { kind: UigfErrorKind.OpenInput, path: string, cause: NativeIoError }
  | { kind: UigfErrorKind.ReadInput, cause: NativeIoError }
  | { kind: UigfErrorKind.Deserialize, cause: string }
  | { kind: UigfErrorKind.InvalidVersion, value: string }
  | { kind: UigfErrorKind.InconsistentUid, actual: Account['uid'], expected: Account['uid'] }
  | { kind: UigfErrorKind.RequiredField, path: string, cursor: number }
  | { kind: UigfErrorKind.EmptySelection }
  | { kind: UigfErrorKind.VacantAccount, business: AccountBusiness, uid: Account['uid'] }
>

export function isUigfError (error: unknown): error is UigfError {
  return isAppError(error) && error.name === NamedUigfError
}
