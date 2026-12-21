import { ToolbarToggleButtonState } from '@fluentui/react-components'
import useToggleButtonStyles from './useToggleButtonStyles'

// This component reimplemented the Fluent UI rendering in order to override some of the default styles.
// See:
//  https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-toolbar/library/src/components/ToolbarToggleButton
//  https://storybooks.fluentui.dev/react/?path=/docs/components-toolbar--docs

export default function useToolbarToggleButtonStyles (state: ToolbarToggleButtonState) {
  useToggleButtonStyles(state)
}
