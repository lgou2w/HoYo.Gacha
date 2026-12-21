import { ToggleButtonState } from '@fluentui/react-components'
import useButtonStyles from './useButtonStyles'

// This component reimplemented the Fluent UI rendering in order to override some of the default styles.
// See:
//  https://github.com/microsoft/fluentui/tree/master/packages/react-components/react-button/library/src/components/ToggleButton
//  https://storybooks.fluentui.dev/react/?path=/docs/components-button-togglebutton--docs

export default function useToggleButtonStyles (state: ToggleButtonState) {
  useButtonStyles(state)
}
