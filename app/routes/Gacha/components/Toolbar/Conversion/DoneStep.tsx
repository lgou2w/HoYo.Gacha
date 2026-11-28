import { ReactNode, useCallback, useMemo } from 'react'
import { Button, Image, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { CheckmarkCircleFilled, FolderOpenRegular, WarningRegular } from '@fluentui/react-icons'
import { AccountBusiness, KeyofAccountBusiness } from '@/api/Account'
import { AppCommands } from '@/api/App'
import BusinessImages from '@/assets/images/BusinessImages'
import CopyButton from '@/components/CopyButton'
import Spacing from '@/components/Spacing'
import { KnownI18nNs, useI18n } from '@/i18n'
import { ExportReport, ImportReport } from '@/routes/Gacha/api/conversion'
import { useConversion } from './hooks'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    height: '100%',
    minHeight: 0,
  },
  header: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    flex: '0 0 auto',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    flex: '1 1 auto',
    minHeight: 0,
    overflowY: 'auto',
  },
  headline: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorStatusSuccessForeground1,
  },
  stats: {
    display: 'flex',
    flexDirection: 'row',
    columnGap: tokens.spacingHorizontalS,
  },
  stat: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    flex: '1 1 0',
    minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  statValue: {
    fontFamily: tokens.fontFamilyNumeric,
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold,
  },
  statLabel: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
    flex: '0 0 auto',
  },
  sectionTitle: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground2,
  },
  warningIcon: {
    color: tokens.colorStatusWarningForeground1,
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
  },
  row: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  rowMuted: {
    backgroundColor: 'transparent',
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}`,
  },
  businessIcon: {
    width: '1.5rem',
    height: '1.5rem',
    aspectRatio: 1,
    flex: '0 0 auto',
    borderRadius: tokens.borderRadiusSmall,
  },
  uid: {
    flex: '0 0 auto',
    minWidth: '9ch',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
  },
  displayName: {
    flex: '0 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  count: {
    flex: '0 0 auto',
    fontFamily: tokens.fontFamilyNumeric,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  unit: {
    flex: '0 0 auto',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  muted: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  pathRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  path: {
    flex: '1 1 auto',
    minWidth: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    wordBreak: 'break-all',
  },
})

export default function DoneStep () {
  const { state } = useConversion()
  const report = state.report

  if (!report) {
    return null
  }

  return isImportReport(report)
    ? <ImportReportView report={report} />
    : <ExportReportView report={report} />
}

function isImportReport (report: ImportReport | ExportReport): report is ImportReport {
  return 'perAccounts' in report
}

const I18nScope = 'Toolbar.Conversion.Dialog'

function ImportReportView (props: { report: ImportReport }) {
  const styles = useStyles()
  const { report } = props
  const { state } = useConversion()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Headline title={t('Done.ImportTitle')} />
        <div className={styles.stats}>
          <Stat value={report.totalImported} label={t('Done.Stat.Imported')} />
          <Stat value={report.totalChanges} label={t('Done.Stat.Changes')} />
          <Stat value={report.totalSkipped} label={t('Done.Stat.Skipped')} />
        </div>
      </div>
      <PathSection
        title={t('Done.SourceFile')}
        path={state.folderOrFilepath}
      />
      <SectionTitle title={t('Done.AccountDetails')} />
      <div className={styles.body}>
        <div className={styles.list}>
          {report.perAccounts.length > 0
            ? report.perAccounts.map((account) => (
                <AccountRow
                  key={`${account.business}-${account.uid}`}
                  business={account.business}
                  uid={account.uid}
                  count={account.imported}
                />
              ))
            : <span className={styles.muted}>{t('Done.NoImportedAccounts')}</span>}
        </div>
        {report.skippedAccounts.length > 0 && (
          <Section title={t('Done.SkippedAccounts')} withWarningIcon>
            {report.skippedAccounts.map((account) => (
              <AccountRow
                key={`${account.business}-${account.uid}`}
                business={account.business}
                uid={account.uid}
                hint={t(`SkipReason.${account.reason}`)}
                muted
              />
            ))}
          </Section>
        )}
      </div>
    </div>
  )
}

function ExportReportView (props: { report: ExportReport }) {
  const styles = useStyles()
  const { report } = props
  const { state, selected } = useConversion()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const total = report.exported.reduce((sum, account) => sum + account.count, 0)

  // The report itself only carries `business` / `uid` / `count`, so the display
  // name has to come from elsewhere: `exportableAccounts` for the customized
  // export, and the account the dialog was opened for in the single export.
  const displayNames = useMemo(() => {
    const map = new Map<string, string>()

    for (const account of state.exportableAccounts) {
      if (account.displayName) {
        map.set(`${account.business}-${account.uid}`, account.displayName)
      }
    }

    const selectedDisplayName = selected?.properties?.displayName
    if (selected && selectedDisplayName) {
      map.set(`${selected.business}-${selected.uid}`, selectedDisplayName)
    }

    return map
  }, [selected, state.exportableAccounts])

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Headline title={t('Done.ExportTitle')} />
        <div className={styles.stats}>
          <Stat value={report.exported.length} label={t('Done.Stat.Accounts')} />
          <Stat value={total} label={t('Done.Stat.Records')} />
        </div>
      </div>
      <PathSection
        title={t('Done.OutputFile')}
        path={report.path}
      />
      <SectionTitle title={t('Done.AccountDetails')} />
      <div className={styles.body}>
        <div className={styles.list}>
          {report.exported.length > 0
            ? report.exported.map((account) => (
                <AccountRow
                  key={`${account.business}-${account.uid}`}
                  business={account.business}
                  uid={account.uid}
                  displayName={displayNames.get(`${account.business}-${account.uid}`)}
                  count={account.count}
                />
              ))
            : <span className={styles.muted}>{t('Done.NoExportedAccounts')}</span>}
        </div>
      </div>
    </div>
  )
}

function Headline (props: { title: string }) {
  const styles = useStyles()
  return (
    <div className={styles.headline}>
      <CheckmarkCircleFilled />
      <span>{props.title}</span>
    </div>
  )
}

function Stat (props: { value: number, label: string }) {
  const styles = useStyles()
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>
        {props.value}
      </span>
      <span className={styles.statLabel}>
        {props.label}
      </span>
    </div>
  )
}

function SectionTitle (props: { title: string, withWarningIcon?: boolean }) {
  const styles = useStyles()
  const { title, withWarningIcon } = props

  return (
    <div className={styles.sectionTitle}>
      {withWarningIcon && <WarningRegular className={styles.warningIcon} />}
      {title}
    </div>
  )
}

function Section (props: { title: string, withWarningIcon?: boolean, children: ReactNode }) {
  const styles = useStyles()
  const { title, withWarningIcon, children } = props

  return (
    <div className={styles.section}>
      <SectionTitle title={title} withWarningIcon={withWarningIcon} />
      <div className={styles.list}>
        {children}
      </div>
    </div>
  )
}

function PathSection (props: { title: string, path: string | null }) {
  const styles = useStyles()
  const { title, path } = props
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })

  const handleReveal = useCallback(() => {
    if (path) {
      AppCommands.revealInExplorer({ path })
    }
  }, [path])

  if (!path) {
    return null
  }

  return (
    <div className={styles.section}>
      <div className={styles.sectionTitle}>
        {title}
      </div>
      <div className={styles.pathRow}>
        <span className={styles.path}>
          {path}
        </span>
        <CopyButton
          content={path}
          appearance="subtle"
          size="small"
          aria-label={t('Done.CopyPath')}
        />
        <Button
          icon={<FolderOpenRegular />}
          appearance="subtle"
          size="small"
          aria-label={t('Done.OpenContainingFolder')}
          title={t('Done.OpenContainingFolder')}
          onClick={handleReveal}
        />
      </div>
    </div>
  )
}

interface AccountRowProps {
  business: AccountBusiness
  uid: number
  displayName?: string | null
  count?: number
  hint?: string
  muted?: boolean
}

function AccountRow (props: AccountRowProps) {
  const styles = useStyles()
  const { business, uid, displayName, count, hint, muted } = props
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const keyof = AccountBusiness[business] as KeyofAccountBusiness

  return (
    <div className={mergeClasses(styles.row, muted && styles.rowMuted)}>
      <Image
        className={styles.businessIcon}
        src={BusinessImages[keyof]?.Icon}
      />
      <span className={styles.uid}>
        {uid}
      </span>
      {displayName && (
        <span className={styles.displayName}>
          {displayName}
        </span>
      )}
      {hint && <span className={styles.muted}>{hint}</span>}
      <Spacing />
      {typeof count === 'number' && (
        <>
          <span className={styles.count}>
            {count}
          </span>
          <span className={styles.unit}>
            {t('Done.RecordUnit')}
          </span>
        </>
      )}
    </div>
  )
}
