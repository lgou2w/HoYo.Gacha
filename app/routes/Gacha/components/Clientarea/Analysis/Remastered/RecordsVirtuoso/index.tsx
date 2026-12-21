import { FC, Ref, useMemo } from 'react'
import { VirtuosoHandle } from 'react-virtuoso'
import { AccountBusiness } from '@/api/Account'
import { BannerStats, Rarity } from '@/routes/Gacha/api/stats'
import { useGridRecordsSuspenseQuery, useVersionLabelSuspenseQuery } from '@/routes/Gacha/components/Clientarea/Analysis/hooks'
import RecordsVirtuosoGrid from './Grid'
import RecordsVirtuosoRow from './Row'
import { RecordsVirtuosoComponentProps, buildVirtuosoItems } from './types'

export interface RecordsVirtuosoProps {
  ref?: Ref<VirtuosoHandle>
  dataset: BannerStats<AccountBusiness>
  rarity: Rarity
}

const Components = {
  Grid: RecordsVirtuosoGrid,
  Row: RecordsVirtuosoRow,
} as const satisfies Record<string, FC<RecordsVirtuosoComponentProps>>

export default function RecordsVirtuoso (props: RecordsVirtuosoProps) {
  const { ref, dataset, rarity } = props

  const { data: useVersionLabel } = useVersionLabelSuspenseQuery()
  const { data: useGridRecords } = useGridRecordsSuspenseQuery()
  const items = useMemo(
    () => buildVirtuosoItems(dataset, rarity, useVersionLabel),
    [dataset, rarity, useVersionLabel],
  )

  const Component = useMemo(
    () => useGridRecords ? Components.Grid : Components.Row,
    [useGridRecords],
  )

  return (
    <Component
      ref={ref}
      category={dataset.category}
      rarity={rarity}
      items={items}
    />
  )
}
