import { useCallback, useEffect, useRef, useState } from 'react'
import { VirtuosoHandle } from 'react-virtuoso'
import { makeStyles, tokens } from '@fluentui/react-components'
import { AccountBusiness } from '@/api/Account'
import { BannerCategory, BannerStats, Rarity } from '@/routes/Gacha/api/stats'
import RecordsNoPurpleTooltip from './RecordsNoPurpleTooltip'
import RecordsTabs, { RecordsTabsProps } from './RecordsTabs'
import RecordsVirtuoso from './RecordsVirtuoso'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 0 auto',
    rowGap: tokens.spacingVerticalS,
  },
})

export interface ColumnItemRecordsProps {
  dataset: BannerStats<AccountBusiness>
}

export default function ColumnItemRecords (props: ColumnItemRecordsProps) {
  const { dataset } = props
  const styles = useStyles()

  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const [rarity, setRarity] = useState(
    dataset.category === BannerCategory.PermanentOde
      ? Rarity.Purple
      : Rarity.Golden,
  )

  const handleSelectRarity = useCallback<Required<RecordsTabsProps>['onChange']>((_, data) => {
    setRarity(data.value as Rarity)
  }, [])

  // Scroll to the top when switching rarity tabs.
  useEffect(() => {
    virtuosoRef.current?.scrollTo({ top: 0 })
  }, [rarity])

  return (
    <div className={styles.root}>
      <RecordsTabs
        category={dataset.category}
        rarity={rarity}
        onChange={handleSelectRarity}
      />
      <RecordsNoPurpleTooltip category={dataset.category} rarity={rarity} />
      <RecordsVirtuoso
        ref={virtuosoRef}
        dataset={dataset}
        rarity={rarity}
      />
    </div>
  )
}
