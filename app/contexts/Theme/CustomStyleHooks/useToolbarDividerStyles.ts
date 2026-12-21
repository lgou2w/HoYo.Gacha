/* eslint-disable react-hooks/immutability */

import { ToolbarDividerState, getSlotClassNameProp_unstable, makeStyles, mergeClasses } from '@fluentui/react-components'
import useDividerStyles from './useDividierStyles'

// This component reimplemented the Fluent UI rendering in order to override some of the default styles.
// See:
//  https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-toolbar/library/src/components/ToolbarDivider
//  https://storybooks.fluentui.dev/react/?path=/docs/components-toolbar--docs

const useStyles = makeStyles({
  root: {
    padding: '0 0.75rem',
  },
})

export default function useToolbarButtonStyles (state: ToolbarDividerState) {
  useDividerStyles(state)

  const styles = useStyles()

  state.root.className = mergeClasses(
    state.root.className,
    styles.root,
    getSlotClassNameProp_unstable(state.root),
  )
}
