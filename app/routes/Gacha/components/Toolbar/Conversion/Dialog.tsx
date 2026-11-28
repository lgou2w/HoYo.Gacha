import { forwardRef, useCallback, useImperativeHandle, useState } from 'react'
import { Button, Checkbox, CheckboxProps, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { produce } from 'immer'
import useWindowResizable from '@/hooks/useWindowResizable'
import { KnownI18nNs, useI18n } from '@/i18n'
import ConfirmStep from './ConfirmStep'
import DoneStep from './DoneStep'
import FormStep from './FormStep'
import ProgressStep from './ProgressStep'
import ConversionProvider, { ConversionProviderProps } from './Provider'
import { useConversion } from './hooks'
import { ConversionMode, ConversionPhase } from './types'

export interface ConversionDialogHandle {
  open (mode: ConversionMode): void
}

export interface ConversionDialogState {
  mode: ConversionMode
  open: boolean
}

const I18nScope = 'Toolbar.Conversion.Dialog'

const ConversionDialog = forwardRef<
  ConversionDialogHandle,
  Pick<ConversionProviderProps, 'business' | 'selected' | 'onSuccess'>
>(function ConversionDialog (props, ref) {
  const { business, selected, onSuccess } = props
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const [state, setState] = useState<ConversionDialogState>({
    mode: ConversionMode.Import,
    open: false,
  })

  const updateState = useCallback((recipe: (draft: ConversionDialogState) => void) => {
    setState((prev) => produce(prev, recipe))
  }, [])

  useWindowResizable(!state.open)
  useImperativeHandle(ref, () => ({
    open (mode) {
      updateState((draft) => {
        draft.mode = mode
        draft.open = true
      })
    },
  }))

  const handleClose = useCallback(() => {
    updateState((draft) => {
      draft.open = false
    })
  }, [updateState])

  return (
    <Dialog open={state.open} modalType="alert">
      <DialogSurface>
        <ConversionProvider
          business={business}
          selected={selected}
          mode={state.mode}
          onClose={handleClose}
          onSuccess={onSuccess}
        >
          <DialogTitle>
            {t('Title', { context: state.mode })}
          </DialogTitle>
          <DialogBody style={{ gap: tokens.spacingVerticalL }}>
            <DialogContentWithSlider />
            <DialogFooterLeft />
            <DialogFooterRight />
          </DialogBody>
        </ConversionProvider>
      </DialogSurface>
    </Dialog>
  )
})

export default ConversionDialog

const useContentStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    maxHeight: '50dvh',
    margin: 0,
    padding: 0,
  },
  track: {
    display: 'flex',
    flexDirection: 'row',
    flex: '1 1 auto',
    columnGap: tokens.spacingHorizontalS,
    width: `calc(200% + ${tokens.spacingHorizontalS})`,
    minHeight: 0,
    transition: `transform ${tokens.durationNormal} ${tokens.curveEasyEase}`,
    transform: 'translateX(0)',
  },
  trackTransform: {
    transform: `translateX(calc(-50% - ${tokens.spacingHorizontalS} / 2))`,
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 0',
    overflowY: 'auto',
    minHeight: 0,
    minWidth: 0,
    boxSizing: 'border-box',
    width: `calc(50% - ${tokens.spacingHorizontalS} / 2)`,
    margin: `calc(-1 * ${tokens.spacingVerticalL})`,
    padding: tokens.spacingVerticalL,
  },
})

function DialogContentWithSlider () {
  const styles = useContentStyles()
  const { state, derived } = useConversion()

  return (
    <DialogContent className={styles.root}>
      <div className={mergeClasses(styles.track, derived.isStep2 && styles.trackTransform)}>
        <div className={styles.panel}>
          <FormStep />
        </div>
        <div className={styles.panel}>
          {/* Parsing has neither a phase nor a view of its own: it commits
              straight to `Confirm` or to the error state, so nothing renders
              here until the long `Running` operation starts. */}
          {state.phase === ConversionPhase.Running && (
            <ProgressStep />
          )}
          {state.phase === ConversionPhase.Confirm && (
            <ConfirmStep />
          )}
          {state.phase === ConversionPhase.Done && (
            <DoneStep />
          )}
        </div>
      </div>
    </DialogContent>
  )
}

function DialogFooterLeft () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, updateState, derived } = useConversion()
  const handleOpenerChange = useCallback<NonNullable<CheckboxProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.opener = data.checked as boolean
    })
  }, [updateState])

  if ((mode === ConversionMode.ExportSelected || mode === ConversionMode.ExportCustomization)
    && state.phase === ConversionPhase.Form
  ) {
    return (
      <DialogActions position="start">
        <Checkbox
          label={t('Action.OpenWhenDone')}
          checked={state.opener}
          onChange={handleOpenerChange}
          disabled={derived.isBusy}
        />
      </DialogActions>
    )
  }
}

function DialogFooterRight () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { state, actions, derived } = useConversion()

  if (state.phase === ConversionPhase.Done) {
    return (
      <DialogActions position="end">
        <Button onClick={actions.close}>
          {t('Action.Close')}
        </Button>
      </DialogActions>
    )
  }

  return (
    <DialogActions position="end">
      {derived.isStep2
        ? (
            <Button onClick={actions.prev} disabled={derived.isBusy}>
              {t('Action.Previous')}
            </Button>
          )
        : (
            <Button onClick={actions.close} disabled={derived.isBusy}>
              {t('Action.Cancel')}
            </Button>
          )}

      <Button
        onClick={derived.isStep2 ? actions.submit : actions.next}
        disabled={derived.isBusy || (derived.isStep2 ? !derived.canSubmit : !derived.canNext)}
        appearance="primary"
      >
        {derived.isStep2 ? t('Action.Confirm') : t('Action.Next')}
      </Button>
    </DialogActions>
  )
}
