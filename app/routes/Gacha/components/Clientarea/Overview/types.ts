import { AccountBusiness } from '@/api/Account'
import { LanguageMetadata } from '@/i18n'
import { AggregatedStats, BannerCategory, BannerStats, Rarity, StatsRecord, UsedPity } from '@/routes/Gacha/api/stats'
import { AggregatedCategory, hasUpBanner } from '@/routes/Gacha/components/types'

export type GridItemId = BannerCategory | AggregatedCategory

/**
 * Default banner order. `Aggregated` is always last and cannot be dragged.
 */
export const DefaultBannerOrders: GridItemId[] = [
  BannerCategory.Character,
  BannerCategory.Weapon,
  BannerCategory.CollabCharacter,
  BannerCategory.CollabWeapon,
  BannerCategory.ChronicledAndLightrace,
  BannerCategory.Permanent,
  BannerCategory.Bangboo,
  BannerCategory.Beginner,
  BannerCategory.PermanentOde,
  BannerCategory.EventOde,
  BannerCategory.ExclusiveRescreening,
  BannerCategory.WEngineReverberation,
  AggregatedCategory,
]

export type GridItemDataset =
  | BannerStats<AccountBusiness>
  | AggregatedStats

interface GridItemDerivedBase {
  isBeginner: boolean
  isPermanent: boolean
  isChronicledAndLightrace: boolean
  isBangboo: boolean
  isPermanentOde: boolean
  isEventOde: boolean

  timeRange: string | null
  [Rarity.Golden]: BannerStats<AccountBusiness>['rarity'][Rarity.Golden]
  [Rarity.Purple]: BannerStats<AccountBusiness>['rarity'][Rarity.Purple]
  hasUp: boolean

  rarityContext: Rarity
  total: number
  sum: number
  averageFormula: string
  average: number
  percentage: number
  nextPity: UsedPity
  up: GridItemDerivedBase[Rarity.Golden]['up'] | null
  showcase: StatsRecord | null
}

export interface BannerGridItemDerived extends GridItemDerivedBase {
  isBanner: true
  isAggregated: false
  category: BannerCategory
}

export interface AggregatedGridItemDerived extends GridItemDerivedBase {
  isBanner: false
  isAggregated: true
  category: AggregatedCategory
}

export type GridItemDerived = BannerGridItemDerived | AggregatedGridItemDerived

export function deriveGridItem (
  dataset: GridItemDataset,
  dayjs: LanguageMetadata['dayjs'],
): GridItemDerived {
  const isBanner = 'category' in dataset
  const category: GridItemId = isBanner ? dataset.category : AggregatedCategory

  const isBeginner = category === BannerCategory.Beginner
  const isPermanent = category === BannerCategory.Permanent
  const isChronicledAndLightrace = category === BannerCategory.ChronicledAndLightrace
  const isBangboo = category === BannerCategory.Bangboo
  const isPermanentOde = category === BannerCategory.PermanentOde
  const isEventOde = category === BannerCategory.EventOde

  let timeRange: string | null = null
  if (dataset.startTime && dataset.endTime) {
    const start = dayjs(dataset.startTime).format('L')
    const end = dayjs(dataset.endTime).format('L')
    timeRange = `${start} - ${end}`.replace(/\//g, '.')
  }

  const golden = dataset.rarity[Rarity.Golden]
  const purple = dataset.rarity[Rarity.Purple]

  const hasUp = isBanner && hasUpBanner(dataset.category)
  const rarityContext = (isPermanentOde ? Rarity.Purple : Rarity.Golden)

  const total = dataset.total
  const rarity = isPermanentOde ? purple : golden
  const { sum, usedPitySum, nextPity, percentage } = rarity

  let average = rarity.average
  let numerator = String(usedPitySum)
  if (isPermanentOde || isEventOde) {
    const costPerPull = 160
    // Convert the total first, since the average pull count is already rounded.
    average = sum > 0 ? Math.round(usedPitySum * costPerPull * 100 / sum) / 100 : 0
    numerator = `${usedPitySum} × ${costPerPull}`
  }
  const averageFormula = average > 0 ? `${numerator} / ${sum} ≈ ${average}` : ''

  const up = hasUp ? golden.up : null
  const showcase: StatsRecord | null
    = isPermanentOde
      ? purple.values[purple.values.length - 1]
      : golden.values[golden.values.length - 1]

  const base = {
    isBeginner,
    isPermanent,
    isChronicledAndLightrace,
    isBangboo,
    isPermanentOde,
    isEventOde,
    timeRange,
    [Rarity.Golden]: golden,
    [Rarity.Purple]: purple,
    hasUp,
    rarityContext,
    total,
    sum,
    averageFormula,
    average,
    percentage,
    nextPity,
    up,
    showcase,
  }

  if (isBanner) {
    return {
      ...base,
      isBanner: true,
      isAggregated: false,
      category: category as BannerCategory,
    }
  } else {
    return {
      ...base,
      isBanner: false,
      isAggregated: true,
      category: AggregatedCategory,
    }
  }
}
