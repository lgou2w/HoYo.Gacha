import { MouseEventHandler, useCallback } from 'react'
import { Button, Field, Input, Radio, RadioGroup, RadioGroupProps, Switch, SwitchProps, makeStyles, tokens } from '@fluentui/react-components'
import { AttachRegular } from '@fluentui/react-icons'
import { AppCommands, PickFileArgs } from '@/api/App'
import { KnownI18nNs, useI18n } from '@/i18n'
import { SaveOnConflict } from '@/routes/Gacha/api/business'
import { UigfVersion } from '@/routes/Gacha/api/conversion'
import { useConversion } from './hooks'
import { ConversionFormat, ConversionMode, SupportedConversionFormatVersions, SupportedConversionModeFormats } from './types'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    height: '100%',
  },
  fieldWrapper: {
    display: 'flex',
    flexDirection: 'row',
    columnGap: tokens.spacingHorizontalS,
  },
  fieldFolderOrFilepathInput: {
    flex: '1 0 auto',
  },
  fieldFormatButton: {
    '[aria-checked=true]:not([disabled])': {
      color: tokens.colorBrandForeground1,
      border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandForeground1}`,
    },
  },
})

export default function FormStep () {
  const styles = useStyles()

  return (
    <div className={styles.root}>
      <FieldFolderOrFilepath />
      <FieldFormat />
      <FieldUigfVersion />
      <FieldSwitcherPretty />
      <FieldSwitcherMinimized />
      <FieldSaveOnConflict />
    </div>
  )
}

const I18nScope = 'Toolbar.Conversion.Dialog'

function FieldFolderOrFilepath () {
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, derived, updateState } = useConversion()
  const isImport = mode === ConversionMode.Import

  const handleClick = useCallback<MouseEventHandler>(async () => {
    const filters: Required<PickFileArgs>['filters'] = [
      [t(`Format.${state.format}`), ['json']],
    ]

    const folderOrFilepath = isImport
      ? await AppCommands.pickFile({ filters })
      : await AppCommands.pickFolder({})

    if (folderOrFilepath) {
      updateState((draft) => {
        draft.folderOrFilepath = folderOrFilepath
        draft.error = null // reset error on change
      })
    }
  }, [isImport, state.format, t, updateState])

  return (
    <Field
      label={isImport ? t('Form.File') : t('Form.Folder')}
      validationMessage={state.error}
      validationState={state.error ? 'error' : 'none'}
      size="large"
      required
    >
      <div className={styles.fieldWrapper}>
        <Input
          className={styles.fieldFolderOrFilepathInput}
          value={state.folderOrFilepath || ''}
          disabled={derived.isBusy}
          placeholder={isImport ? t('Form.FilePlaceholder') : t('Form.FolderPlaceholder')}
          contentBefore={<AttachRegular />}
          appearance="filled-darker"
          autoComplete="off"
          readOnly
        />
        <Button
          onClick={handleClick}
          disabled={derived.isBusy}
          size="large"
        >
          {t('Form.Select')}
        </Button>
      </div>
    </Field>
  )
}

function FieldFormat () {
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { business, mode, state, derived, updateState } = useConversion()
  const handleChange = useCallback<MouseEventHandler<HTMLButtonElement>>((evt) => {
    const format = evt.currentTarget.value as ConversionFormat | undefined
    if (format) {
      updateState((draft) => {
        draft.format = format
        draft.uigfVersion = SupportedConversionFormatVersions[format][0] || UigfVersion.V4_2
        draft.switchers.pretty = false
        draft.switchers.minimized = false
      })
    }
  }, [updateState])

  return (
    <Field
      label={t('Form.Format')}
      size="large"
      required
    >
      <div className={styles.fieldWrapper}>
        {SupportedConversionModeFormats[business][mode].map((format) => (
          <Button
            className={styles.fieldFormatButton}
            key={format}
            value={format}
            aria-checked={format === state.format}
            onClick={handleChange}
            disabled={derived.isBusy}
            appearance="outline"
          >
            {t(`Format.${format}`)}
          </Button>
        ))}
      </div>
    </Field>
  )
}

// Export only
function FieldUigfVersion () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, derived, updateState } = useConversion()
  const handleChange = useCallback<NonNullable<RadioGroupProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.uigfVersion = data.value as UigfVersion
    })
  }, [updateState])

  if (mode === ConversionMode.Import) {
    return null
  }

  if (state.format !== ConversionFormat.ClassicUigf
    && state.format !== ConversionFormat.ClassicSrgf
    && state.format !== ConversionFormat.Uigf
  ) {
    return null
  }

  return (
    <Field
      label={t('Form.Version')}
      size="large"
    >
      <RadioGroup
        onChange={handleChange}
        value={state.uigfVersion}
        disabled={derived.isBusy}
        layout="horizontal"
      >
        {SupportedConversionFormatVersions[state.format].map((version) => (
          <Radio key={version} value={version} label={version} />
        ))}
      </RadioGroup>
    </Field>
  )
}

// Export only
function FieldSwitcherPretty () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, derived, updateState } = useConversion()
  const handleChange = useCallback<NonNullable<SwitchProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.switchers.pretty = data.checked
    })
  }, [updateState])

  if (mode === ConversionMode.Import) {
    return null
  }

  return (
    <Field
      label={t('Form.Pretty')}
      validationMessage={t('Form.PrettyDescription')}
      validationState="none"
      size="large"
    >
      <Switch
        labelPosition="after"
        label={state.switchers.pretty ? t('Form.Enabled') : t('Form.Disabled')}
        onChange={handleChange}
        checked={state.switchers.pretty}
        disabled={derived.isBusy}
      />
    </Field>
  )
}

// Export only
function FieldSwitcherMinimized () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, derived, updateState } = useConversion()
  const handleChange = useCallback<NonNullable<SwitchProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.switchers.minimized = data.checked
    })
  }, [updateState])

  if (mode === ConversionMode.Import) {
    return null
  }

  return (
    <Field
      label={t('Form.Minimized')}
      validationMessage={t('Form.MinimizedDescription')}
      validationState="warning"
      size="large"
    >
      <Switch
        labelPosition="after"
        label={state.switchers.minimized ? t('Form.Enabled') : t('Form.Disabled')}
        onChange={handleChange}
        checked={state.switchers.minimized}
        disabled={derived.isBusy}
      />
    </Field>
  )
}

// Import only
function FieldSaveOnConflict () {
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const { mode, state, derived, updateState } = useConversion()
  const handleChange = useCallback<NonNullable<RadioGroupProps['onChange']>>((_, data) => {
    updateState((draft) => {
      draft.saveOnConflict = data.value as SaveOnConflict
    })
  }, [updateState])

  if (mode !== ConversionMode.Import) {
    return null
  }

  return (
    <Field
      label={t('Form.SaveOnConflict')}
      size="large"
    >
      <RadioGroup
        onChange={handleChange}
        value={state.saveOnConflict}
        disabled={derived.isBusy}
        layout="horizontal"
      >
        {Object.values(SaveOnConflict).map((value) => (
          <Radio key={value} value={value} label={t(`SaveOnConflict.${value}`)} />
        ))}
      </RadioGroup>
    </Field>
  )
}
