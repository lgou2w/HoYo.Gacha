import { forwardRef, useCallback, useMemo } from 'react'
import { GridComponents, GridItemContent, VirtuosoGrid } from 'react-virtuoso'
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import GridItem, { GridItemNextPity } from './GridItem'
import { RecordsVirtuosoComponentProps, RecordsVirtuosoContext, RecordsVirtuosoItem, RecordsVirtuosoItemKind } from './types'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexGrow: 1,
  },
})

export default function RecordsVirtuosoGrid (props: RecordsVirtuosoComponentProps) {
  const { ref, category, rarity, items } = props
  const styles = useStyles()

  const context = useMemo<RecordsVirtuosoContext>(
    () => ({ category, rarity }),
    [category, rarity],
  )

  const filteredItems = useMemo(
    () => items.filter((item) => item.kind !== RecordsVirtuosoItemKind.Version),
    [items],
  )

  const itemContent = useCallback<GridItemContent<RecordsVirtuosoItem, RecordsVirtuosoContext>>((_index, data, context) => {
    switch (data.kind) {
      case RecordsVirtuosoItemKind.Item:
        return (
          <GridItem
            category={context.category}
            rarity={context.rarity}
            record={data.record}
            prevRecord={data.prevRecord}
          />
        )
      case RecordsVirtuosoItemKind.NextPity:
        return (
          <GridItemNextPity
            value={data.value}
            progress={data.progress}
            endTime={data.endTime}
          />
        )
      case RecordsVirtuosoItemKind.Version:
        return null
        // return (
        //   <Divider inset>
        //     {`v${data.version}`}
        //   </Divider>
        // )
    }
  }, [])

  return (
    <VirtuosoGrid<RecordsVirtuosoItem, RecordsVirtuosoContext>
      className={styles.root}
      ref={ref}
      data={filteredItems}
      context={context}
      components={GridItemComponents}
      itemContent={itemContent}
    />
  )
}

const useComponentStyles = makeStyles({
  list: {
    display: 'flex',
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: tokens.spacingVerticalS,
    position: 'relative',
  },
  itemWrapper: {
    position: 'relative',
    display: 'flex',
    flex: `0 0 calc((100% - ${tokens.spacingVerticalS} * 2) / 3)`,
    ':nth-last-child(-n+3)': {
      marginBottom: '1px',
    },
  },
})

const GridItemComponents: GridComponents<RecordsVirtuosoContext> = {
  List: forwardRef(function GridItemList (props, ref) {
    // eslint-disable-next-line react/prop-types, @typescript-eslint/no-unused-vars
    const { className, context, children, ...rest } = props
    const styles = useComponentStyles()

    return (
      <div ref={ref} className={mergeClasses(className, styles.list)} {...rest}>
        {children}
      </div>
    )
  }),
  Item: forwardRef(function GridItemWrapper (props, ref) {
    // eslint-disable-next-line react/prop-types, @typescript-eslint/no-unused-vars
    const { className, context, children, ...rest } = props
    const styles = useComponentStyles()

    return (
      <div
        ref={ref}
        className={mergeClasses(className, styles.itemWrapper)}
        {...rest}
      >
        {children}
      </div>
    )
  }),
}
