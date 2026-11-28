import { MouseEventHandler, useCallback, useRef } from 'react'
import { Menu, MenuButton, MenuDivider, MenuGroup, MenuGroupHeader, MenuItem, MenuList, MenuPopover, MenuTrigger, makeStyles, shorthands, tokens } from '@fluentui/react-components'
import { ArrowSwapRegular, ArrowSyncRegular, CopyArrowRightRegular, DocumentAddRegular, PersonArrowRightRegular } from '@fluentui/react-icons'
import { AccountBusiness, KeyofAccountBusiness } from '@/api/Account'
import { KnownI18nNs, useI18n } from '@/i18n'
import { ExportReport, ImportReport } from '@/routes/Gacha/api/conversion'
import ToolbarContainer from '@/routes/Gacha/components/Toolbar/Container'
import { useAccount } from '@/routes/Gacha/contexts/Account/hooks'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'
import { invalidateBusinessGachaStatsQueries } from '@/routes/Gacha/contexts/Stats/query'
import ConversionDialog, { ConversionDialogHandle } from './Dialog'
import { ConversionMode } from './types'

export default function Conversion () {
  return (
    <ToolbarContainer
      icon={ArrowSwapRegular}
      label={{
        tKey: 'Toolbar.Conversion.Label',
        tNs: KnownI18nNs.GachaPage,
      }}
    >
      <ConversionMenu />
    </ToolbarContainer>
  )
}

const useInnerStyles = makeStyles({
  trigger: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    '[aria-expanded=true]': {
      color: tokens.colorBrandForeground2Hover,
      boxShadow: tokens.shadow2,
      ...shorthands.borderColor(tokens.colorBrandStroke1),
    },
  },
})

function ConversionMenu () {
  const styles = useInnerStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: 'Toolbar.Conversion' })
  const business = useBusiness()
  const { selected } = useAccount()

  const dialogRef = useRef<ConversionDialogHandle>(null)
  const handleClick = useCallback<MouseEventHandler>((evt) => {
    const mode = evt.currentTarget.getAttribute('data-mode') as ConversionMode | undefined
    if (mode && dialogRef.current) {
      dialogRef.current.open(mode)
    }
  }, [])

  // An import changes stored records, so every cached stats query of the
  // businesses it touched is stale. It may touch a business other than the
  // current one (a UIGF v4 file can hold several), which is why the affected
  // businesses are read from the report instead of assumed. An export writes a
  // file and leaves the database alone, so it refreshes nothing.
  const handleSuccess = useCallback((report: ImportReport | ExportReport) => {
    if (!('perAccounts' in report)) {
      return
    }

    const keyofs = new Set(
      report.perAccounts.map((account) => AccountBusiness[account.business] as KeyofAccountBusiness),
    )

    keyofs.forEach((keyof) => {
      void invalidateBusinessGachaStatsQueries(keyof)
    })
  }, [])

  return (
    <>
      <Menu
        positioning={{ offset: { crossAxis: 0, mainAxis: 8 } }}
        closeOnScroll
      >
        <MenuTrigger disableButtonEnhancement>
          <MenuButton
            className={styles.trigger}
            icon={<ArrowSyncRegular />}
            appearance="outline"
            size="small"
          >
            {t('Button')}
          </MenuButton>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuGroup>
              <MenuGroupHeader>
                {t('Import.Label')}
              </MenuGroupHeader>
              <MenuItem
                icon={<DocumentAddRegular />}
                data-mode={ConversionMode.Import}
                onClick={handleClick}
              >
                {t('Import.Guide')}
              </MenuItem>
            </MenuGroup>
            <MenuDivider />
            <MenuGroup>
              <MenuGroupHeader>
                {t('Export.Label')}
              </MenuGroupHeader>
              <MenuItem
                icon={<PersonArrowRightRegular />}
                data-mode={ConversionMode.ExportSelected}
                onClick={handleClick}
                disabled={!selected}
              >
                {t('Export.Selected')}
              </MenuItem>
              <MenuItem
                icon={<CopyArrowRightRegular />}
                data-mode={ConversionMode.ExportCustomization}
                onClick={handleClick}
              >
                {t('Export.Customization')}
              </MenuItem>
            </MenuGroup>
          </MenuList>
        </MenuPopover>
      </Menu>
      <ConversionDialog
        ref={dialogRef}
        business={business.value}
        selected={selected}
        onSuccess={handleSuccess}
      />
    </>
  )
}
