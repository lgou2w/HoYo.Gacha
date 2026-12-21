import { Trans } from 'react-i18next'
import { Caption1, Tooltip, makeStyles, tokens } from '@fluentui/react-components'
import { ZenlessZoneZero } from '@/api/Account'
import { KnownI18nNs, useI18n } from '@/i18n'
import { BannerCategory, Rarity } from '@/routes/Gacha/api/stats'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'

const useStyles = makeStyles({
  root: {
    textAlign: 'right',
  },
  text: {
    color: tokens.colorBrandForeground2,
    borderBottom: `${tokens.strokeWidthThin} dashed ${tokens.colorBrandStroke2}`,
    cursor: 'help',
  },
  // The columns area is horizontally wheel-scrolled; a `position: fixed`
  // tooltip would swallow that wheel while the pointer rests on it.
  tooltip: {
    pointerEvents: 'none',
  },
  brand: { color: tokens.colorBrandForeground1 },
  purple: { color: tokens.colorPaletteBerryForeground1 },
})

export interface RecordsNoPurpleTooltipProps {
  category: BannerCategory
  rarity: Rarity
}

export default function RecordsNoPurpleTooltip (props: RecordsNoPurpleTooltipProps) {
  const { rarity, category } = props
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage })
  const business = useBusiness()

  // Zenless Zone Zero:
  //   Since v3.1 (2026/07/29): Custom Search (定制调频)
  //   https://www.miyoushe.com/zzz/article/76756493
  //   https://www.hoyolab.com/article/45889814
  const shouldRender = business.toBe(ZenlessZoneZero)
    && rarity === Rarity.Purple
    && (category === BannerCategory.Character
      || category === BannerCategory.Weapon
      || category === BannerCategory.ExclusiveRescreening
      || category === BannerCategory.WEngineReverberation)

  if (!shouldRender) {
    return null
  }

  return (
    <div className={styles.root}>
      <Tooltip
        content={{
          className: styles.tooltip,
          children: (
            <Trans
              ns={KnownI18nNs.GachaPage}
              i18nKey="Clientarea.Analysis.Remastered.ColumnItem.Records.NoPurpleUp.Tooltip"
              values={{ keyof: business.keyof }}
              components={{
                1: <span className={styles.brand} />,
                2: <span className={styles.purple} />,
              }}
            />
          ),
        }}
        relationship="label"
        positioning="above-end"
        withArrow
      >
        <Caption1 className={styles.text}>
          {t('Clientarea.Analysis.Remastered.ColumnItem.Records.NoPurpleUp.Text')}
        </Caption1>
      </Tooltip>
    </div>
  )
}
