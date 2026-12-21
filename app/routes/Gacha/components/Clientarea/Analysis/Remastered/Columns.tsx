import { useCallback } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'
import useHorizontalWheelScroll from '@/hooks/useHorizontalWheelScroll'
import { BannerCategory } from '@/routes/Gacha/api/stats'
import { useBannerSortable, useVisibleBanners } from '@/routes/Gacha/contexts/BannerSortable/hooks'
import SortableList, { SortableListProps } from '@/routes/Gacha/contexts/Sortable/List'
import { useGachaStats } from '@/routes/Gacha/contexts/Stats/hooks'
import ColumnItem from './ColumnItem'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 0 auto',
    rowGap: tokens.spacingVerticalL,
  },
  columns: {
    display: 'flex',
    flexDirection: 'row',
    height: '100%',
    overflow: 'auto hidden',
    padding: `${tokens.spacingVerticalXS} 0`,
  },
  columnWrapper: {
    flex: 1,
    minWidth: '15rem',
    margin: `0 ${tokens.spacingHorizontalS}`,
    ':first-child': {
      marginLeft: tokens.spacingHorizontalXS,
    },
    ':last-child': {
      marginRight: tokens.spacingHorizontalXS,
    },
  },
})

export default function AnalysisColumns () {
  const styles = useStyles()

  const stats = useGachaStats()
  const banners = useBannerSortable()
  const visibleBanners = useVisibleBanners(stats, banners)

  const itemContent = useCallback<SortableListProps<BannerCategory>['itemContent']>((id, _index, sortable) => {
    const dataset = stats?.banners[id]
    if (!dataset) {
      return null
    }

    return (
      <div ref={sortable.ref} className={styles.columnWrapper}>
        <ColumnItem
          dataset={dataset}
          dragRef={sortable.handleRef}
        />
      </div>
    )
  }, [stats?.banners, styles.columnWrapper])

  const { handleWheel, cancel: cancelScroll } = useHorizontalWheelScroll({
    ease: 0.15,
    step: 1.2,
    shouldHandle: shouldPreventHorizontalScroll,
  })

  return (
    <div className={styles.root}>
      <SortableList
        className={styles.columns}
        onWheel={handleWheel}
        onDragStart={cancelScroll}
        onReorder={banners.reorder}
        items={visibleBanners}
        itemContent={itemContent}
        axis="horizontal"
      />
    </div>
  )
}

// Wheel controls horizontal scrolling
function shouldPreventHorizontalScroll (evt: WheelEvent | React.WheelEvent) {
  const currentTarget = evt.currentTarget as HTMLElement
  let el: Element | null = evt.target instanceof Element ? evt.target : null

  // Walk up the DOM: any nested vertical scroll container owns the wheel (the
  // Virtuoso scroller sets `overflow-y: auto` inline), everything else inside
  // the columns area is ours to scroll sideways.
  //
  // `parentElement` + `Element` instead of `parentNode` + `HTMLElement`
  // deliberately keeps going through non-HTML nodes: icons are `<svg>`, and
  // bailing out there silently disabled horizontal scrolling over them.
  while (el && el !== currentTarget) {
    if (el instanceof HTMLElement && isVerticalScrollContainer(el)) {
      return false
    }
    el = el.parentElement
  }

  return el === currentTarget
}

function isVerticalScrollContainer (el: HTMLElement) {
  const inline = el.style.overflowY
  if (inline) {
    // `overflow-y` is set inline by the Virtuoso scroller, and by anything that
    // opted into wheel scrolling on purpose. Trust it over the cascade.
    return inline === 'auto' || inline === 'scroll'
  }

  // Fallback for containers that only get `overflow-y` from a stylesheet.
  const computed = getComputedStyle(el).overflowY
  return computed === 'auto' || computed === 'scroll'
}
