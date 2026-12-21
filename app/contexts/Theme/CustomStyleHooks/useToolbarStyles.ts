/* eslint-disable react-hooks/immutability */

import { ToolbarState, getSlotClassNameProp_unstable, makeStyles, mergeClasses } from '@fluentui/react-components'

// This component reimplemented the Fluent UI rendering in order to override some of the default styles.
// See:
//  https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-toolbar/library/src/components/Toolbar
//  https://storybooks.fluentui.dev/react/?path=/docs/components-toolbar--docs

const useStyles = makeStyles({
  root: {
    padding: '0.25rem 0.5rem',
  },
  small: {
    padding: `0 0.25rem`,
  },
  medium: {
    padding: `0.25rem 0.5rem`,
  },
  large: {
    padding: `0.25rem 1.25rem`,
  },
})

export default function useToolbarStyles (state: ToolbarState) {
  const styles = useStyles()

  state.root.className = mergeClasses(
    state.root.className,
    styles.root,
    styles[state.size],
    getSlotClassNameProp_unstable(state.root),
  )
}
