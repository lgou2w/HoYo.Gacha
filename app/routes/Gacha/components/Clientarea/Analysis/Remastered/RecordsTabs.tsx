import { useMemo } from 'react'
import { Divider, SelectTabEventHandler, Tab, TabList, makeStyles, mergeClasses, tabClassNames, tokens } from '@fluentui/react-components'
import { useI18n } from '@/i18n'
import { BannerCategory, Rarity } from '@/routes/Gacha/api/stats'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'
import capitalize from '@/utilities/capitalize'

const useStyles = makeStyles({
  root: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
  },
})

export interface RecordsTabsProps {
  category: BannerCategory
  rarity: Rarity
  onChange?: SelectTabEventHandler
}

export default function RecordsTabs (props: RecordsTabsProps) {
  const { category, rarity, onChange } = props
  const styles = useStyles()

  const availableRarities = useMemo(() => (
    category === BannerCategory.PermanentOde
      ? [Rarity.Purple, Rarity.Blue]
      : [Rarity.Golden, Rarity.Purple]
  ), [category])

  return (
    <TabList
      className={styles.root}
      selectedValue={rarity}
      onTabSelect={onChange}
      appearance="subtle"
      size="small"
    >
      {availableRarities.map((rarity, index) => (
        <RecordsTab
          key={rarity}
          value={rarity}
          isFirst={index === 0}
        />
      ))}
    </TabList>
  )
}

const useTabStyles = makeStyles({
  root: {
    flexGrow: 1,
  },
  [Rarity.Golden]: {
    '&:enabled:hover': {
      [`& .${tabClassNames.content}`]: {
        color: tokens.colorPaletteMarigoldForeground1,
      },
    },
    [`& .${tabClassNames.content}`]: {
      color: tokens.colorPaletteMarigoldForeground1,
    },
  },
  [Rarity.Purple]: {
    '&:enabled:hover': {
      [`& .${tabClassNames.content}`]: {
        color: tokens.colorPaletteBerryForeground1,
      },
    },
    [`& .${tabClassNames.content}`]: {
      color: tokens.colorPaletteBerryForeground1,
    },
  },
  [Rarity.Blue]: {
    '&:enabled:hover': {
      [`& .${tabClassNames.content}`]: {
        color: tokens.colorPaletteBlueBorderActive,
      },
    },
    [`& .${tabClassNames.content}`]: {
      color: tokens.colorPaletteBlueBorderActive,
    },
  },
  [Rarity.Green]: {},
  divider: {
    flexGrow: 0,
  },
})

interface RecordsTabProps {
  value: Rarity
  isFirst?: boolean
}

function RecordsTab (props: RecordsTabProps) {
  const { value, isFirst } = props
  const styles = useTabStyles()

  const { t } = useI18n()
  const business = useBusiness()

  return (
    <>
      {!isFirst && <Divider className={styles.divider} vertical />}
      <Tab
        className={mergeClasses(styles.root, styles[value])}
        value={value}
      >
        {t(`Common:${business.keyof}.Gacha.Rarity.${capitalize(value)}`)}
      </Tab>
    </>
  )
}
