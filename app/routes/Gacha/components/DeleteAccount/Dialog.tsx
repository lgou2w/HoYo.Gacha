import { MouseEventHandler, forwardRef, useCallback, useImperativeHandle, useMemo, useState } from 'react'
import { Button, Checkbox, CheckboxProps, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Switch, SwitchProps, makeStyles, tokens } from '@fluentui/react-components'
import { produce } from 'immer'
import { Account } from '@/api/Account'
import useWindowResizable from '@/hooks/useWindowResizable'
import { KnownI18nNs, useI18n } from '@/i18n'
import { useDeleteAccountWholeMutation } from '@/routes/Gacha/contexts/Account/hooks'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'

export interface DeleteAccountDialogHandle {
  open (owner: Account): void
}

interface DeleteAccountDialogState {
  owner: Account | null
  open: boolean
  whole: boolean
  confirms: [boolean, boolean, boolean]
}

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
  },
  confirms: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
  },
})

const DeleteAccountDialog = forwardRef<
  DeleteAccountDialogHandle
>(function DeleteAccountDialog (_, ref) {
  const styles = useStyles()
  const { t, constants: { gacha: gachaLocale } } = useI18n({ ns: KnownI18nNs.GachaPage, scope: 'DeleteAccount.Dialog' })
  const business = useBusiness()
  const [state, setState] = useState<DeleteAccountDialogState>({
    owner: null,
    open: false,
    whole: false,
    confirms: [false, false, false],
  })

  const updateState = useCallback((recipe: (draft: DeleteAccountDialogState) => void) => {
    setState((prev) => produce(prev, recipe))
  }, [])

  useWindowResizable(!state.open)
  useImperativeHandle(ref, () => ({
    open (owner) {
      updateState((draft) => {
        draft.owner = owner
        draft.open = true
        draft.whole = false
        draft.confirms = [false, false, false]
      })
    },
  }), [updateState])

  const deleteAccountWholeMutation = useDeleteAccountWholeMutation()
  const handleDelete = useCallback<MouseEventHandler>(async () => {
    if (!state.owner) {
      return
    }

    // FIXME: Normally, this shouldn't throw an error,
    // but database errors are an exception.
    await deleteAccountWholeMutation.mutateAsync({
      business: business.value,
      uid: state.owner.uid,
      whole: state.whole,
      customLocale: gachaLocale,
    })

    // Done
    updateState((draft) => {
      draft.open = false
    })
  }, [business.value, deleteAccountWholeMutation, gachaLocale, state.owner, state.whole, updateState])

  const handleCancel = useCallback<MouseEventHandler>(() => {
    updateState((draft) => {
      draft.open = false
    })
  }, [updateState])

  const handleWholeChange = useCallback<NonNullable<SwitchProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.whole = data.checked
      // Reset confirms
      if (!data.checked) {
        draft.confirms = [false, false, false]
      }
    })
  }, [updateState])

  const handleConfirmChange = useCallback<NonNullable<CheckboxProps['onChange']>>((evt, data) => {
    updateState((draft) => {
      const indexData = evt.target.getAttribute('data-index')
      if (!indexData) {
        return
      }

      const index = +indexData
      const checked = data.checked as boolean

      draft.confirms[index] = checked
      if (!checked) {
        for (let i = index + 1; i < draft.confirms.length; i++) {
          draft.confirms[i] = false
        }
      }
    })
  }, [updateState])

  const visibleConfirms = useMemo(() => {
    if (!state.whole) {
      return 0
    }

    const firstUncheckedIndex = state.confirms.findIndex((checked) => !checked)
    if (firstUncheckedIndex === -1) {
      return state.confirms.length
    } else {
      return Math.min(firstUncheckedIndex + 1, state.confirms.length)
    }
  }, [state.confirms, state.whole])

  const uid = state.owner?.uid
  const displayName = state.owner?.properties?.displayName

  const busy = deleteAccountWholeMutation.isPending
  const submitDisabled = useMemo(
    () => busy || (state.whole && !state.confirms.every((checked) => checked)),
    [busy, state.confirms, state.whole],
  )

  return (
    <Dialog open={state.open} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {t('Title', { keyof: business.keyof })}
          </DialogTitle>
          <DialogContent className={styles.content}>
            <Field label={t('Uid')} orientation="horizontal">
              <Input appearance="filled-darker" value={String(uid)} readOnly />
            </Field>
            {displayName && (
              <Field label={t('DisplayName')} orientation="horizontal">
                <Input appearance="filled-darker" value={displayName} readOnly />
              </Field>
            )}
            <Field
              label={t('Whole.Label')}
              validationMessage={t('Whole.Information')}
              validationState="error"
              orientation="horizontal"
            >
              <Switch
                checked={state.whole}
                onChange={handleWholeChange}
                disabled={busy}
              />
            </Field>
            {state.whole && (
              <div className={styles.confirms}>
                {Array.from({ length: visibleConfirms }).map((_, index) => (
                  <Checkbox
                    key={`Confirm-${index}`}
                    label={t(`Confirm.${index + 1}`)}
                    checked={state.confirms[index]}
                    onChange={handleConfirmChange}
                    disabled={(index > 0 && !state.confirms[index - 1]) || busy}
                    data-index={index}
                  />
                ))}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="secondary"
              disabled={busy}
              onClick={handleCancel}
            >
              {t('Cancel')}
            </Button>
            <Button
              appearance="primary"
              disabled={submitDisabled}
              onClick={handleDelete}
            >
              {t('Submit')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
})

export default DeleteAccountDialog
