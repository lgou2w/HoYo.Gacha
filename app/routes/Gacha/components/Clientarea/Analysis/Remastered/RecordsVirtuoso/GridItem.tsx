import { memo, useMemo } from 'react'
import { Caption1, Image, Tooltip, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import GachaImageNone from '@/assets/images/Gacha/None.avif'
import { KnownI18nNs, useI18n } from '@/i18n'
import { BannerCategory, Rarity, StatsRecord } from '@/routes/Gacha/api/stats'
import GachaImage from '@/routes/Gacha/components/Image'
import { hasUpBanner } from '@/routes/Gacha/components/types'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'
import useStatsRecordTooltip from '@/routes/Gacha/hooks/useStatsRecordTooltip'

const useStyles = makeStyles({
  root: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '100%',
    padding: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAlpha}`,
    userSelect: 'none',
    zIndex: 0,
    '::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: tokens.borderRadiusMedium,
      opacity: 0.15,
      zIndex: -1,
    },
  },
  item: {
    '::before': {
      backgroundColor: tokens.colorBrandBackground,
    },
  },
  nextPity: {
    '::before': {
      backgroundColor: tokens.colorPaletteDarkOrangeBackground3,
    },
  },
  icon: {
    height: '100%',
    width: '100%',
    aspectRatio: 1,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackgroundAlpha,
    border: `${tokens.strokeWidthThicker} solid ${tokens.colorNeutralStrokeAlpha}`,
  },
  upBadge: {
    position: 'absolute',
    top: tokens.spacingVerticalXXS,
    right: tokens.spacingVerticalXS,
    textShadow: tokens.shadow2,
    [`[data-rarity="${Rarity.Golden}"]`]: {
      color: tokens.colorPaletteMarigoldForeground1,
    },
    [`[data-rarity="${Rarity.Purple}"]`]: {
      color: tokens.colorPaletteBerryForeground1,
    },
  },
  tooltip: {
    whiteSpace: 'pre-wrap',
    // `position: fixed` tooltips are laid out against the viewport, so the
    // browser resolves the wheel against the document instead of the Virtuoso
    // scroller: with the pointer resting on a visible tooltip the grid could no
    // longer be scrolled at all. Tooltips here are read-only, therefore they are
    // transparent to hit-testing and every pointer/wheel event reaches the item
    // (and thus the scroller) underneath.
    pointerEvents: 'none',
  },
})

export interface GridItemProps {
  category: BannerCategory
  rarity: Rarity
  record: StatsRecord
  prevRecord?: StatsRecord | null
}

const I18nScope = 'Clientarea.Analysis.Remastered.ColumnItem.Records'

const GridItem = memo(function GridItem (props: GridItemProps) {
  const { category, rarity, record } = props
  const styles = useStyles()

  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const business = useBusiness()

  const buildTooltip = useStatsRecordTooltip()
  const tooltip = useMemo(
    () => buildTooltip({ keyof: business.keyof, input: record }),
    [buildTooltip, business.keyof, record],
  )

  const hasUp = hasUpBanner(category)

  return (
    <Tooltip
      content={{
        className: styles.tooltip,
        children: tooltip,
      }}
      positioning="above-start"
      relationship="label"
      withArrow
    >
      <div className={mergeClasses(styles.root, styles.item)}>
        <GachaImage
          className={styles.icon}
          keyof={business.keyof}
          itemCategory={record.itemCategory}
          itemId={record.itemId}
        />
        {hasUp && record.isUp && (
          <Caption1
            className={styles.upBadge}
            data-rarity={rarity}
            wrap={false}
          >
            {t('Up')}
          </Caption1>
        )}
        <Caption1>
          {record.usedPity?.value ?? 0}
        </Caption1>
      </div>
    </Tooltip>
  )
})

export interface GridItemNextPityProps {
  value: number
  progress: number
  endTime?: string | null
}

const GridItemNextPity = memo(function GridItemNextPity (props: GridItemNextPityProps) {
  const { value, endTime } = props
  const styles = useStyles()
  const { dayjs, t } = useI18n({ ns: KnownI18nNs.GachaPage })

  return (
    <Tooltip
      content={{
        className: styles.tooltip,
        children: endTime
          ? dayjs(endTime).format('LLLL')
          : t('Clientarea.Analysis.Remastered.ColumnItem.NoData'),
      }}
      positioning="above-start"
      relationship="label"
      withArrow
    >
      <div className={mergeClasses(styles.root, styles.nextPity)}>
        <Image className={styles.icon} src={GachaImageNone} />
        <Caption1>
          {value}
        </Caption1>
      </div>
    </Tooltip>
  )
})

export default GridItem
export {
  GridItemNextPity,
}
