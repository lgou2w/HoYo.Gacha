import { PropsWithChildren, useCallback, useMemo, useRef, useState } from 'react'
import { Channel } from '@tauri-apps/api/core'
import { produce } from 'immer'
import { Account, AccountBusiness, KeyofAccountBusiness } from '@/api/Account'
import errorTrans from '@/api/errorTrans'
import { useI18n } from '@/i18n'
import { BusinessCommands, ExportRecordsSingleArgs, ExportRecordsUigfConfirmArgs, ImportRecordsSingleArgs, ImportRecordsUigfConfirmArgs, SaveOnConflict } from '@/routes/Gacha/api/business'
import { ClassicSrgfReaderOptions, ClassicSrgfWriterOptions, ClassicUigfReaderOptions, ClassicUigfWriterOptions, ConversionSummary, ExportReport, ExportableAccount, ImportProgress, ImportReport, UigfVersion } from '@/routes/Gacha/api/conversion'
import { ConversionContext, ConversionFormat, ConversionMode, ConversionPhase, ConversionState, ConversionStateValue, SupportedConversionFormatVersions, SupportedConversionModeFormats } from './types'

export interface ConversionProviderProps {
  business: AccountBusiness
  selected: Account | null
  mode: ConversionMode
  onClose (): void
  /**
   * Called once a conversion finished successfully, with the report it produced.
   * The report is what lets the caller refresh exactly the affected businesses.
   */
  onSuccess?: (report: ImportReport | ExportReport) => void
}

export default function ConversionProvider (props: PropsWithChildren<ConversionProviderProps>) {
  const { business, selected, mode, onClose, onSuccess, children } = props
  const { t, dayjs, constants: { gacha: gachaLocale } } = useI18n()

  const format = SupportedConversionModeFormats[business][mode][0] || ConversionFormat.Uigf
  const uigfVersion = SupportedConversionFormatVersions[format][0] || UigfVersion.V4_2

  const [state, setState] = useState<ConversionState>({
    phase: ConversionPhase.Form,
    error: null,
    folderOrFilepath: null,
    format,
    uigfVersion,
    saveOnConflict: SaveOnConflict.Nothing,
    switchers: {
      pretty: false,
      minimized: false,
    },
    opener: true,
    exportableAccounts: [],
    summary: null,
    accounts: {},
    report: null,
    progress: null,
  })

  const updateState = useCallback((recipe: (draft: ConversionState) => void) => {
    setState((prev) => produce(prev, recipe))
  }, [])

  /**
   * Re-entrancy guard that deliberately lives **outside** render state.
   *
   * A `busy` flag in state meant every click committed twice (once to flip
   * `busy`, once with the result). Each commit re-rendered the dialog and
   * toggled something visible — dimmed inputs, a footer that unmounted, a
   * `Preparing` panel — which is what read as flicker/twitching. A ref gives
   * the same double-click protection with zero renders, so one user action
   * produces at most one visible commit.
   */
  const pendingRef = useRef(false)
  const runExclusive = useCallback(async (task: () => Promise<void>) => {
    if (pendingRef.current) {
      return
    }

    pendingRef.current = true
    try {
      await task()
    } finally {
      pendingRef.current = false
    }
  }, [])

  const handleError = useCallback((error: unknown, fallbackPhase: ConversionPhase) => {
    updateState((draft) => {
      draft.error = errorTrans(t, error)
      draft.phase = fallbackPhase
      draft.progress = null
    })
  }, [t, updateState])

  /**
   * Parsing has no UI of its own: nothing is written to render state before the
   * `await`, so a successful parse produces exactly one commit (straight into
   * `Confirm`) and a failed one exactly one commit (the error), never an
   * intermediate "preparing" render.
   */
  const handleImportPrepare = useCallback(() => runExclusive(async () => {
    let summary: ConversionSummary
    try {
      summary = await BusinessCommands.importRecordsUigfPrepare({
        input: state.folderOrFilepath!,
      })
    } catch (error) {
      handleError(error, ConversionPhase.Form)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Confirm
      draft.error = null
      draft.summary = summary

      const accounts: ConversionState['accounts'] = {}
      summary.accounts.forEach((account) => {
        const keyof = AccountBusiness[account.business] as KeyofAccountBusiness
        if (!accounts[keyof]) accounts[keyof] = {}
        accounts[keyof][account.uid] = {
          checked: true,
          lang: account.lang || gachaLocale,
        }
      })
      draft.accounts = accounts
    })
  }), [gachaLocale, handleError, runExclusive, state.folderOrFilepath, updateState])

  const handleImportConfirm = useCallback(() => runExclusive(async () => {
    updateState((draft) => {
      draft.phase = ConversionPhase.Running
      draft.error = null
      draft.progress = {
        current: 0,
        total: 0,
      }
    })

    const progressChannel = new Channel<ImportProgress>((progress) => {
      if (progress.phase === 'saving') {
        updateState((draft) => {
          draft.progress = {
            current: progress.current,
            total: progress.total,
          }
        })
      }
    })

    const businesses = Object.entries(state.accounts)
      .reduce((acc, [keyof, uids]) => {
        const selected = Object.entries(uids)
          .filter(([, account]) => account.checked)
          .map(([uid]) => +uid)

        if (selected.length > 0) {
          acc[AccountBusiness[keyof as KeyofAccountBusiness]] = selected
        }

        return acc
      }, {} as ImportRecordsUigfConfirmArgs['selection']['businesses'])

    let report: ImportReport
    try {
      report = await BusinessCommands.importRecordsUigfConfirm({
        input: state.folderOrFilepath!,
        selection: {
          businesses,
          fallbackLang: gachaLocale,
        },
        saveOnConflict: state.saveOnConflict,
        progressChannel,
      })
    } catch (error) {
      handleError(error, ConversionPhase.Confirm)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Done
      draft.report = report
    })
    onSuccess?.(report)
  }), [gachaLocale, handleError, onSuccess, runExclusive, state.folderOrFilepath, state.saveOnConflict, state.accounts, updateState])

  const handleImportSingle = useCallback(() => runExclusive(async () => {
    if (!selected || state.format === ConversionFormat.Uigf) {
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Running
      draft.error = null
      draft.progress = {
        current: 0,
        total: 0,
      }
    })

    const progressChannel = new Channel<ImportProgress>((progress) => {
      if (progress.phase === 'saving') {
        updateState((draft) => {
          draft.progress = {
            current: progress.current,
            total: progress.total,
          }
        })
      }
    })

    const readerArgs = state.format === ConversionFormat.ClassicUigf
      ? {
          uid: selected.uid,
          lang: gachaLocale,
        } as ClassicUigfReaderOptions
      : {
          uid: selected.uid,
        } as ClassicSrgfReaderOptions

    let report: ImportReport
    try {
      report = await BusinessCommands.importRecordsSingle({
        reader: { [state.format]: readerArgs } as ImportRecordsSingleArgs['reader'],
        input: state.folderOrFilepath!,
        saveOnConflict: state.saveOnConflict,
        progressChannel,
      })
    } catch (error) {
      handleError(error, ConversionPhase.Form)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Done
      draft.report = report
      draft.error = null
    })
    onSuccess?.(report)
  }), [gachaLocale, handleError, onSuccess, runExclusive, selected, state.folderOrFilepath, state.format, state.saveOnConflict, updateState])

  const handleExportPrepare = useCallback(() => runExclusive(async () => {
    let exportableAccounts: ExportableAccount[]
    try {
      exportableAccounts = await BusinessCommands.exportRecordsUigfPrepare()
    } catch (error) {
      handleError(error, ConversionPhase.Form)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Confirm
      draft.error = null
      draft.exportableAccounts = exportableAccounts

      const accounts: ConversionState['accounts'] = {}
      exportableAccounts.forEach((account) => {
        const keyof = AccountBusiness[account.business] as KeyofAccountBusiness
        if (!accounts[keyof]) accounts[keyof] = {}
        accounts[keyof][account.uid] = {
          checked: false,
          lang: account.lastLang,
        }
      })
      draft.accounts = accounts
    })
  }), [handleError, runExclusive, updateState])

  const handleExportConfirm = useCallback(() => runExclusive(async () => {
    const accounts = Object.entries(state.accounts)
      .reduce((acc, [keyof, uids]) => {
        const selected = Object.entries(uids)
          .filter(([, account]) => account.checked)

        if (selected.length > 0) {
          const business = AccountBusiness[keyof as KeyofAccountBusiness]
          acc[business] = selected.reduce((acc, [uid, account]) => {
            acc[+uid] = account.lang
            return acc
          }, {} as Record<Account['uid'], string>)
        }

        return acc
      }, {} as ExportRecordsUigfConfirmArgs['plan']['accounts'])

    if (Object.keys(accounts).length === 0) {
      // Unreachable from the UI (`derived.canSubmit` disables the button), but
      // passing an empty plan to the backend would silently write an empty file.
      updateState((draft) => {
        draft.phase = ConversionPhase.Confirm
        draft.error = t('GachaPage:Toolbar.Conversion.Dialog.Confirm.NothingSelected')
      })
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Running
      draft.error = null
    })

    const exportTime = new Date()
    const datetime = dayjs(exportTime).format('YYYYMMDD_HHmmss')
    const filename = `${__APP_NAME__}_${state.format}_${datetime}`
    const plan: ExportRecordsUigfConfirmArgs['plan'] = {
      version: state.uigfVersion as typeof SupportedConversionFormatVersions[ConversionFormat.Uigf][number],
      accounts,
      exportTime: exportTime.toISOString(),
      pretty: state.switchers.pretty,
      minimized: state.switchers.minimized,
    }

    let report: ExportReport
    try {
      report = await BusinessCommands.exportRecordsUigfConfirm({
        plan,
        outputDir: state.folderOrFilepath!,
        filename,
        opener: state.opener,
      })
    } catch (error) {
      handleError(error, ConversionPhase.Confirm)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Done
      draft.report = report
    })
    onSuccess?.(report)
  }), [dayjs, handleError, onSuccess, runExclusive, state.accounts, state.folderOrFilepath, state.format, state.opener, state.switchers.minimized, state.switchers.pretty, state.uigfVersion, t, updateState])

  const handleExportSelected = useCallback(() => runExclusive(async () => {
    if (!selected) {
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Running
      draft.error = null
    })

    let promise: Promise<ExportReport>
    if (state.format === ConversionFormat.Uigf) {
      const exportTime = new Date()
      const datetime = dayjs(exportTime).format('YYYYMMDD_HHmmss')
      const filename = `${__APP_NAME__}_${state.format}_${datetime}`
      const plan: ExportRecordsUigfConfirmArgs['plan'] = {
        version: state.uigfVersion as typeof SupportedConversionFormatVersions[ConversionFormat.Uigf][number],
        accounts: {
          [business]: {
            [selected.uid]: gachaLocale,
          },
        },
        exportTime: exportTime.toISOString(),
        pretty: state.switchers.pretty,
        minimized: state.switchers.minimized,
      }

      promise = BusinessCommands.exportRecordsUigfConfirm({
        plan,
        outputDir: state.folderOrFilepath!,
        filename,
        opener: state.opener,
      })
    } else {
      const exportTime = new Date()
      const datetime = dayjs(exportTime).format('YYYYMMDD_HHmmss')
      const filename = `${__APP_NAME__}_${state.format}_${datetime}`

      const writerArgs = state.format === ConversionFormat.ClassicUigf
        ? {
            uigfVersion: state.uigfVersion,
            uid: selected.uid,
            lang: gachaLocale,
            exportTime: exportTime.toISOString(),
            pretty: state.switchers.pretty,
          } as ClassicUigfWriterOptions
        : {
            srgfVersion: state.uigfVersion,
            uid: selected.uid,
            lang: gachaLocale,
            exportTime: exportTime.toISOString(),
            pretty: state.switchers.pretty,
          } as ClassicSrgfWriterOptions

      promise = BusinessCommands.exportRecordsSingle({
        writer: { [state.format]: writerArgs } as ExportRecordsSingleArgs['writer'],
        outputDir: state.folderOrFilepath!,
        filename,
        opener: state.opener,
      })
    }

    let report: ExportReport
    try {
      report = await promise
    } catch (error) {
      handleError(error, ConversionPhase.Form)
      return
    }

    updateState((draft) => {
      draft.phase = ConversionPhase.Done
      draft.report = report
      draft.error = null
    })
    onSuccess?.(report)
  }), [business, dayjs, gachaLocale, handleError, onSuccess, runExclusive, selected, state.folderOrFilepath, state.format, state.opener, state.switchers.minimized, state.switchers.pretty, state.uigfVersion, updateState])

  const handleNext = useCallback(async () => {
    if (mode === ConversionMode.Import) {
      if (state.format === ConversionFormat.Uigf) {
        await handleImportPrepare()
      } else {
        await handleImportSingle()
      }
    } else if (mode === ConversionMode.ExportCustomization) {
      await handleExportPrepare()
    } else {
      await handleExportSelected()
    }
  }, [handleExportPrepare, handleExportSelected, handleImportPrepare, handleImportSingle, mode, state.format])

  const handlePrev = useCallback(() => {
    updateState((draft) => {
      draft.phase = ConversionPhase.Form
      draft.error = null
    })
  }, [updateState])

  const handleSubmit = useCallback(async () => {
    if (mode === ConversionMode.Import) {
      await handleImportConfirm()
    } else {
      await handleExportConfirm()
    }
  }, [handleExportConfirm, handleImportConfirm, mode])

  // Only phases with real content of their own live on panel 2. Parsing has no
  // phase at all (see `handleImportPrepare` / `handleExportPrepare`).
  const isStep2 = state.phase === ConversionPhase.Confirm
    || state.phase === ConversionPhase.Running
    || state.phase === ConversionPhase.Done

  // `Running` is the only long, visible operation, so it is the single source
  // of "busy". Short operations are guarded by `runExclusive` and never render.
  const isBusy = state.phase === ConversionPhase.Running

  // `ExportSelected` exports the account the dialog was opened for, and the
  // classic single-account importers need a uid to read the file into. The UIGF
  // v4 import and the customized export decide from the file / confirmation
  // step instead, so they only need a path.
  const needsSelected = mode === ConversionMode.ExportSelected
    || (mode === ConversionMode.Import && state.format !== ConversionFormat.Uigf)

  const canNext = state.phase === ConversionPhase.Form
    && !!state.folderOrFilepath
    && (!needsSelected || !!selected)

  const hasSelectedAccount = useMemo(() => {
    return Object.values(state.accounts).some((uids) =>
      Object.values(uids).some((account) => account.checked),
    )
  }, [state.accounts])

  const canSubmit = state.phase === ConversionPhase.Confirm && hasSelectedAccount

  const actions = useMemo<ConversionStateValue['actions']>(() => ({
    next: handleNext,
    prev: handlePrev,
    close: onClose,
    submit: handleSubmit,
  }), [handleNext, handlePrev, handleSubmit, onClose])

  const derived = useMemo<ConversionStateValue['derived']>(() => ({
    isStep2,
    isBusy,
    canNext,
    canSubmit,
  }), [canNext, canSubmit, isBusy, isStep2])

  const contextState = useMemo<ConversionStateValue>(() => ({
    business,
    mode,
    selected,
    state,
    updateState,
    actions,
    derived,
  }), [actions, business, derived, mode, selected, state, updateState])

  return (
    <ConversionContext value={contextState}>
      {children}
    </ConversionContext>
  )
}
