import { ToolbarButtonState } from '@fluentui/react-components'
import useButtonStyles from './useButtonStyles'

// This component reimplemented the Fluent UI rendering in order to override some of the default styles.
// See:
//  https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-toolbar/library/src/components/ToolbarButton
//  https://storybooks.fluentui.dev/react/?path=/docs/components-toolbar--docs

export default function useToolbarButtonStyles (state: ToolbarButtonState) {
  useButtonStyles(state)
}
