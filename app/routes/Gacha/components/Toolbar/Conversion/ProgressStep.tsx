import { ProgressBar, Spinner, makeStyles, tokens } from '@fluentui/react-components'
import { KnownI18nNs, useI18n } from '@/i18n'
import { useConversion } from './hooks'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    rowGap: tokens.spacingVerticalL,
    height: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalL}`,
  },
  barWrapper: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    width: '100%',
    maxWidth: '26rem',
  },
  label: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  counter: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyNumeric,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
})

/**
 * Working view for `Running`, shared by every import / export path.
 *
 * Only `Running` renders this: parsing a file has no phase at all (it commits
 * straight to `Confirm`), so this component never flashes for a fast operation.
 *
 * The bar is **determinate only** once the backend reports a non-zero total.
 * `state.progress` is seeded as `{ current: 0, total: 0 }` and the first
 * `Saving` event arrives only after the file has been parsed and the records
 * counted — that window is exactly "we are still reading", so it must stay
 * indeterminate rather than render a misleading 0%.
 *
 * This is also why single-account imports (Classic UIGF / SRGF) and the
 * two-step UIGF import can share one component: they emit the identical
 * `ImportProgress::Saving` stream, they only differ in *when* `Running` starts.
 * Exports never pass a progress channel, so `progress` stays `null` and they
 * fall back to the indeterminate spinner.
 */
export default function ProgressStep () {
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: 'Toolbar.Conversion.Dialog' })
  const { state } = useConversion()
  const total = state.progress?.total ?? 0
  const current = state.progress?.current ?? 0

  if (total <= 0) {
    return (
      <div className={styles.root}>
        <Spinner
          size="large"
          labelPosition="below"
          label={t('Progress.Processing')}
        />
      </div>
    )
  }

  const value = current / total

  return (
    <div className={styles.root}>
      <div className={styles.barWrapper}>
        <span className={styles.label}>
          {t('Progress.Writing')}
        </span>
        <ProgressBar
          value={value}
          thickness="large"
        />
        <div className={styles.counter}>
          <span>
            {t('Progress.Counter', { current, total })}
          </span>
          <span>
            {t('Progress.Percentage', { value: Math.round(value * 100) })}
          </span>
        </div>
      </div>
    </div>
  )
}
