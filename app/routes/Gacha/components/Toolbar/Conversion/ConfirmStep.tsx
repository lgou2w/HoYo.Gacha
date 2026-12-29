import { useCallback, useMemo } from 'react'
import { Dropdown, DropdownProps, Image, MessageBar, MessageBarBody, Option, Table, TableBody, TableCell, TableCellLayout, TableHeader, TableHeaderCell, TableRow, TableSelectionCell, makeStyles, tokens, typographyStyles } from '@fluentui/react-components'
import { useQuery } from '@tanstack/react-query'
import { Account, AccountBusiness, KeyofAccountBusiness, KnownAccountProperties } from '@/api/Account'
import MetadataCommands from '@/api/Metadata'
import BusinessImages from '@/assets/images/BusinessImages'
import { KnownI18nNs, useI18n } from '@/i18n'
import { useConversion } from './hooks'
import { ConversionMode } from './types'

const CountWidth = '4rem'
const LangWidth = '8rem'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    height: '100%',
    minHeight: 0,
  },
  tableEmpty: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground3,
  },
  tableWrapper: {
    minHeight: 0,
    flex: '1 1 auto',
    overflowY: 'auto',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
  },
  headerCount: {
    maxWidth: CountWidth,
  },
  headerLang: {
    maxWidth: LangWidth,
  },
})

interface TableItem {
  id: string
  keyof: KeyofAccountBusiness
  business: AccountBusiness
  uid: Account['uid']
  displayName?: KnownAccountProperties['displayName']
  lang: string
  count?: number
  lastTime?: string | null
}

const I18nScope = 'Toolbar.Conversion.Dialog'

export default function ConfirmStep () {
  const styles = useStyles()
  const { business, mode, state, updateState } = useConversion()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const isImport = mode === ConversionMode.Import

  const items = useMemo(() => {
    const result: TableItem[] = []
    const accounts = Object.entries(state.accounts) as [
      KeyofAccountBusiness,
      Record<number, { checked: boolean, lang: string }>,
    ][]

    for (const [keyof, uids] of accounts) {
      const business = AccountBusiness[keyof] as AccountBusiness
      for (const [uidStr, account] of Object.entries(uids)) {
        const uid = Number(uidStr)

        let displayName: TableItem['displayName']
        let count: TableItem['count']
        let lastTime: TableItem['lastTime']
        if (mode === ConversionMode.Import) {
          const summary = state.summary?.accounts
            .find((a) => a.business === business && a.uid === uid)
          count = summary?.count
          lastTime = summary?.lastTime
        } else {
          const exportable = state.exportableAccounts
            .find((a) => a.business === business && a.uid === uid)
          displayName = exportable?.displayName
          count = exportable?.recordCount
          lastTime = exportable?.lastTime
        }

        result.push({
          id: `${keyof}-${uid}`,
          keyof,
          business,
          uid,
          displayName,
          lang: account.lang,
          count,
          lastTime,
        })
      }
    }
    return result
  }, [state.accounts, state.summary, state.exportableAccounts, mode])

  const checkedItems = items.filter((item) => state.accounts[item.keyof]?.[item.uid]?.checked)
  const allRowsSelected = items.length > 0 && checkedItems.length === items.length
  const someRowsSelected = checkedItems.length > 0 && !allRowsSelected

  const toggleAllRows = useCallback(() => {
    const targetChecked = !allRowsSelected
    updateState((draft) => {
      Object.values(draft.accounts).forEach((uids) => {
        Object.values(uids).forEach((account) => {
          account.checked = targetChecked
        })
      })
    })
  }, [allRowsSelected, updateState])

  const avilableLocalesQuery = useQuery({
    enabled: !isImport,
    staleTime: 60 * 1000, // 60 s
    queryKey: ['Conversion', 'Export', 'AvilableLocales', AccountBusiness[business]],
    queryFn: async function avilableLocalesQueryFn () {
      const locales = await MetadataCommands.locales({ business })
      locales?.sort((a, b) => a.localeCompare(b))
      return locales
    },
  })

  if (items.length === 0) {
    return (
      <div className={styles.root}>
        <p className={styles.tableEmpty}>
          {t('Confirm.Empty')}
        </p>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      {state.error && (
        <MessageBar intent="error">
          <MessageBarBody>
            {state.error}
          </MessageBarBody>
        </MessageBar>
      )}
      <div className={styles.tableWrapper}>
        <Table noNativeElements>
          <TableHeader>
            <TableRow>
              <TableSelectionCell
                onClick={toggleAllRows}
                checked={allRowsSelected ? true : someRowsSelected ? 'mixed' : false}
              />
              <TableHeaderCell>
                {t('Confirm.Account')}
              </TableHeaderCell>
              <TableHeaderCell className={styles.headerCount}>
                {t('Confirm.Count')}
              </TableHeaderCell>
              <TableHeaderCell>
                {t('Confirm.LastTime')}
              </TableHeaderCell>
              {!isImport && (
                <TableHeaderCell className={styles.headerLang}>
                  {t('Confirm.Lang')}
                </TableHeaderCell>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableItemRow
                key={item.id}
                item={item}
                locales={avilableLocalesQuery.data}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

const useTableItemRowStyles = makeStyles({
  root: {
    cursor: 'pointer',
  },
  icon: {
    width: '2rem',
    height: '2rem',
    aspectRatio: 1,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow2,
  },
  uid: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  cellCount: {
    maxWidth: CountWidth,
    fontFamily: tokens.fontFamilyNumeric,
  },
  cellTime: {
    ...typographyStyles.caption1,
    fontFamily: tokens.fontFamilyMonospace,
  },
  cellLang: {
    maxWidth: LangWidth,
  },
  cellLangDropdownWrapper: {
    display: 'flex',
  },
  cellLangDropdown: {
    minWidth: `calc(${LangWidth} - 2rem)`,
  },
})

interface TableItemRowProps {
  item: TableItem
  locales: string[] | null | undefined
}

function TableItemRow (props: TableItemRowProps) {
  const { item: { keyof, uid, displayName, lang, count, lastTime }, locales } = props
  const styles = useTableItemRowStyles()
  const { mode, state, updateState } = useConversion()
  const { dayjs } = useI18n({ ns: KnownI18nNs.GachaPage })

  const isImport = mode === ConversionMode.Import

  const handleToggleRow = useCallback(
    (keyof: KeyofAccountBusiness, uid: number) => () => {
      updateState((draft) => {
        const account = draft.accounts[keyof]?.[uid]
        if (account) {
          account.checked = !account.checked
        }
      })
    },
    [updateState],
  )

  const handleLangSelect = useCallback<
    (keyof: KeyofAccountBusiness, uid: number) => NonNullable<DropdownProps['onOptionSelect']>
  >(
    (keyof, uid) => (_, data) => {
      const lang = data.optionValue
      if (lang) {
        updateState((draft) => {
          draft.accounts[keyof]![uid].lang = lang
        })
      }
    },
    [updateState],
  )

  const handleStopPropagation = useCallback((evt: React.MouseEvent | React.KeyboardEvent) => {
    evt.stopPropagation()
  }, [])

  const selected = state.accounts[keyof]?.[uid]?.checked ?? false
  return (
    <TableRow
      className={styles.root}
      onClick={handleToggleRow(keyof, uid)}
      appearance={selected ? 'brand' : 'none'}
      aria-selected={selected}
    >
      <TableSelectionCell checked={selected} />
      <TableCell>
        <TableCellLayout
          media={<Image className={styles.icon} src={BusinessImages[keyof]!.Icon} />}
          main={{ className: styles.uid }}
          description={displayName}
        >
          {uid}
        </TableCellLayout>
      </TableCell>
      <TableCell className={styles.cellCount}>
        {count ?? '-'}
      </TableCell>
      <TableCell className={styles.cellTime}>
        {lastTime
          ? dayjs(lastTime).format('YYYY-MM-DD HH:mm:ss')
          : '-'}
      </TableCell>
      {!isImport && (
        <TableCell className={styles.cellLang}>
          <div
            className={styles.cellLangDropdownWrapper}
            onClick={handleStopPropagation}
            onKeyDown={handleStopPropagation}
          >
            <Dropdown
              className={styles.cellLangDropdown}
              value={lang}
              disabled={!selected}
              onOptionSelect={handleLangSelect(keyof, uid)}
              positioning="below-end"
            >
              {locales?.map((locale) => (
                <Option key={locale} value={locale}>
                  {locale}
                </Option>
              ))}
            </Dropdown>
          </div>
        </TableCell>
      )}
    </TableRow>
  )
}
