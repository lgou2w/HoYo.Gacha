import { useCallback, useMemo } from 'react'
import { ItemContent, Virtuoso } from 'react-virtuoso'
import { Divider, makeStyles } from '@fluentui/react-components'
import RowItem, { RowItemNextPity, RowItemWrapper } from './RowItem'
import {
  RecordsVirtuosoComponentProps,
  RecordsVirtuosoContext,
  RecordsVirtuosoItem,
  RecordsVirtuosoItemKind,
} from './types'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexGrow: 1,
  },
})

export default function RecordsVirtuosoRow (props: RecordsVirtuosoComponentProps) {
  const { ref, category, rarity, items } = props
  const styles = useStyles()

  const context = useMemo<RecordsVirtuosoContext>(
    () => ({ category, rarity }),
    [category, rarity],
  )

  const itemContent = useCallback<ItemContent<RecordsVirtuosoItem, RecordsVirtuosoContext>>((_index, data, context) => {
    switch (data.kind) {
      case RecordsVirtuosoItemKind.Item:
        return (
          <RowItemWrapper kind="item">
            <RowItem
              category={context.category}
              rarity={context.rarity}
              record={data.record}
              prevRecord={data.prevRecord}
            />
          </RowItemWrapper>
        )
      case RecordsVirtuosoItemKind.NextPity:
        return (
          <RowItemWrapper kind="item">
            <RowItemNextPity
              value={data.value}
              progress={data.progress}
              endTime={data.endTime}
            />
          </RowItemWrapper>
        )
      case RecordsVirtuosoItemKind.Version:
        return (
          <RowItemWrapper>
            <Divider inset>
              {`v${data.version}`}
            </Divider>
          </RowItemWrapper>
        )
    }
  }, [])

  return (
    <Virtuoso<RecordsVirtuosoItem, RecordsVirtuosoContext>
      className={styles.root}
      ref={ref}
      data={items}
      context={context}
      itemContent={itemContent}
    />
  )
}
