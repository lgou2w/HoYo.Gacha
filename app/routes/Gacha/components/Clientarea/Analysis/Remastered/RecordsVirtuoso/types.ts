import { FC, Ref } from 'react'
import { VirtuosoHandle } from 'react-virtuoso'
import { AccountBusiness } from '@/api/Account'
import { BannerCategory, BannerStats, PityRarityStats, Rarity, StatsRecord } from '@/routes/Gacha/api/stats'

export interface RecordsVirtuosoContext {
  category: BannerCategory
  rarity: Rarity
}

export enum RecordsVirtuosoItemKind {
  Item = 'Item',
  Version = 'Version',
  NextPity = 'NextPity',
}

export type RecordsVirtuosoItem = {
  kind: RecordsVirtuosoItemKind.Item
  record: StatsRecord
  prevRecord?: StatsRecord | null
} | {
  kind: RecordsVirtuosoItemKind.Version
  version: string
} | {
  kind: RecordsVirtuosoItemKind.NextPity
  value: number
  progress: number
  endTime?: string | null
}

/**
 * Flatten a banner's rarity bucket into the item list consumed by
 * `Virtuoso`.
 *
 * Order before reversing:
 *
 * ```
 * [item][item]...  ← records, oldest first
 * [vA.B]           ← version separator between groups
 * [item][item]...
 * [vC.D]
 * [item]...
 * [next pity]      ← last in array
 * ```
 *
 * `reverse()` flips it so the newest record and the next-pity row appear
 * at the top of the list.
 */
export function buildVirtuosoItems (
  dataset: BannerStats<AccountBusiness>,
  rarity: Rarity,
  useVersionLabel: boolean,
): RecordsVirtuosoItem[] {
  const bucket = dataset.rarity[rarity]
  const records = bucket?.values || []

  const items: RecordsVirtuosoItem[] = []
  let i = 0
  while (i < records.length) {
    const currVersion = records[i].version
    while (i < records.length && records[i].version === currVersion) {
      items.push({
        kind: RecordsVirtuosoItemKind.Item,
        record: records[i],
        prevRecord: records[i - 1],
      })
      i++
    }

    if (useVersionLabel && currVersion) {
      items.push({
        kind: RecordsVirtuosoItemKind.Version,
        version: currVersion,
      })
    }
  }

  let nextPity: PityRarityStats['nextPity'] | undefined
  if (bucket && 'nextPity' in bucket && typeof (nextPity = bucket.nextPity) === 'object') {
    items.push({
      kind: RecordsVirtuosoItemKind.NextPity,
      value: nextPity.value,
      progress: nextPity.progress,
      endTime: dataset.endTime,
    })
  }

  items.reverse()
  return items
}

// Component

export interface RecordsVirtuosoComponentProps {
  ref?: Ref<VirtuosoHandle>
  category: BannerCategory
  rarity: Rarity
  items: RecordsVirtuosoItem[]
}

export type RecordsVirtuosoComponent = FC<RecordsVirtuosoComponentProps>
