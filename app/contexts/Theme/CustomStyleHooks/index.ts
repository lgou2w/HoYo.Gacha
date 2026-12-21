import { BorderRadiusTokens, FluentProviderCustomStyleHooks, FontSizeTokens, HorizontalSpacingTokens, LineHeightTokens, StrokeWidthTokens, VerticalSpacingTokens } from '@fluentui/react-components'
import useBadgeStyles from './useBadgeStyles'
import useButtonStyles from './useButtonStyles'
import useCheckboxStyles from './useCheckboxStyles'
import useDialogActionsStyles from './useDialogActionsStyles'
import useDialogBodyStyles from './useDialogBodyStyles'
import useDialogContentStyles from './useDialogContentStyles'
import useDialogSurfaceStyles from './useDialogSurfaceStyles'
import useDividerStyles from './useDividierStyles'
import useFieldStyles from './useFieldStyles'
import useInputStyles from './useInputStyles'
import useMenuButtonStyles from './useMenuButtonStyles'
import useMenuGroupHeaderStyles from './useMenuGroupHeaderStyles'
import useMenuItemCheckboxStyles from './useMenuItemCheckboxStyles'
import useMenuItemRadioStyles from './useMenuItemRadioStyles'
import useMenuItemStyles from './useMenuItemStyles'
import useMenuListStyles from './useMenuListStyles'
import useMenuPopoverStyles from './useMenuPopoverStyles'
import useMenuSplitGroupStyles from './useMenuSplitGroupStyles'
import useMessageBarStyles from './useMessageBarStyles'
import useRadioStyles from './useRadioStyles'
import useSkeletonItemStyles from './useSkeletonItemStyles'
import useSpinnerStyles from './useSpinnerStyles'
import useSplitButtonStyles from './useSplitButtonStyles'
import useSwitchStyles from './useSwitchStyles'
import useTabStyles from './useTabStyles'
import useTableCellStyles from './useTableCellStyles'
import useTableHeaderCellStyles from './useTableHeaderCellStyles'
import useToastBodyStyles from './useToastBodyStyles'
import useToastContainerStyles from './useToastContainerStyles'
import useToastFooterStyles from './useToastFooterStyles'
import useToastStyles from './useToastStyles'
import useToastTitleStyles from './useToastTitleStyles'
import useToggleButtonStyles from './useToggleButtonStyles'
import useToolbarButtonStyles from './useToolbarButtonStyles'
import useToolbarDividerStyles from './useToolbarDividerStyles'
import useToolbarRadioButtonStyles from './useToolbarRadioButtonStyles'
import useToolbarStyles from './useToolbarStyles'
import useToolbarToggleButtonStyles from './useToolbarToggleButtonStyles'
import useTooltipStyles from './useTooltipStyles'

// Customizing a theme
// https://storybooks.fluentui.dev/react/?path=/docs/theme-theme-designer--docs
// https://storybooks.fluentui.dev/react/?path=/docs/concepts-developer-theming--docs
// https://github.com/microsoft/fluentui/tree/master/packages/tokens/src/global

// Convert px -> rem
export const OverridedFluentTokens:
  & FontSizeTokens
  & LineHeightTokens
  & BorderRadiusTokens
  & StrokeWidthTokens
  & HorizontalSpacingTokens
  & VerticalSpacingTokens = {
    fontSizeBase100: '0.625rem',
    fontSizeBase200: '0.75rem',
    fontSizeBase300: '0.875rem',
    fontSizeBase400: '1rem',
    fontSizeBase500: '1.25rem',
    fontSizeBase600: '1.5rem',
    fontSizeHero700: '1.75rem',
    fontSizeHero800: '2rem',
    fontSizeHero900: '2.5rem',
    fontSizeHero1000: '4.25rem',
    lineHeightBase100: '0.875rem',
    lineHeightBase200: '1rem',
    lineHeightBase300: '1.25rem',
    lineHeightBase400: '1.375rem',
    lineHeightBase500: '1.75rem',
    lineHeightBase600: '2rem',
    lineHeightHero700: '2.25rem',
    lineHeightHero800: '2.5rem',
    lineHeightHero900: '3.25rem',
    lineHeightHero1000: '5.75rem',
    borderRadiusNone: '0',
    borderRadiusSmall: '0.125rem',
    borderRadiusMedium: '0.25rem',
    borderRadiusLarge: '0.375rem',
    borderRadiusXLarge: '0.5rem',
    borderRadius2XLarge: '0.75rem',
    borderRadius3XLarge: '1rem',
    borderRadius4XLarge: '1.5rem',
    borderRadius5XLarge: '2rem',
    borderRadius6XLarge: '2.5rem',
    borderRadiusCircular: '625rem',
    strokeWidthThin: '0.0625rem',
    strokeWidthThick: '0.125rem',
    strokeWidthThicker: '0.1875rem',
    strokeWidthThickest: '0.25rem',
    spacingHorizontalNone: '0',
    spacingHorizontalXXS: '0.125rem',
    spacingHorizontalXS: '0.25rem',
    spacingHorizontalSNudge: '0.375rem',
    spacingHorizontalS: '0.5rem',
    spacingHorizontalMNudge: '0.625rem',
    spacingHorizontalM: '0.75rem',
    spacingHorizontalL: '1rem',
    spacingHorizontalXL: '1.25rem',
    spacingHorizontalXXL: '1.5rem',
    spacingHorizontalXXXL: '2rem',
    spacingVerticalNone: '0',
    spacingVerticalXXS: '0.125rem',
    spacingVerticalXS: '0.25rem',
    spacingVerticalSNudge: '0.375rem',
    spacingVerticalS: '0.5rem',
    spacingVerticalMNudge: '0.625rem',
    spacingVerticalM: '0.75rem',
    spacingVerticalL: '1rem',
    spacingVerticalXL: '1.25rem',
    spacingVerticalXXL: '1.5rem',
    spacingVerticalXXXL: '2rem',
  }

// Fluent UI v9.62.0
// Custom Style Hooks
// https://storybooks.fluentui.dev/react/?path=/docs/concepts-developer-advanced-styling-techniques--docs
// https://github.com/microsoft/fluentui/pull/34166
type CustomStyleHook = (state: unknown) => void

export const CustomStyleHooks: FluentProviderCustomStyleHooks = {
  useBadgeStyles_unstable: useBadgeStyles as CustomStyleHook,
  useButtonStyles_unstable: useButtonStyles as CustomStyleHook,
  useCheckboxStyles_unstable: useCheckboxStyles as CustomStyleHook,
  useDialogActionsStyles_unstable: useDialogActionsStyles as CustomStyleHook,
  useDialogBodyStyles_unstable: useDialogBodyStyles as CustomStyleHook,
  useDialogContentStyles_unstable: useDialogContentStyles as CustomStyleHook,
  useDialogSurfaceStyles_unstable: useDialogSurfaceStyles as CustomStyleHook,
  useDividerStyles_unstable: useDividerStyles as CustomStyleHook,
  useFieldStyles_unstable: useFieldStyles as CustomStyleHook,
  useInputStyles_unstable: useInputStyles as CustomStyleHook,
  useMenuButtonStyles_unstable: useMenuButtonStyles as CustomStyleHook,
  useMenuGroupHeaderStyles_unstable: useMenuGroupHeaderStyles as CustomStyleHook,
  useMenuItemCheckboxStyles_unstable: useMenuItemCheckboxStyles as CustomStyleHook,
  useMenuItemRadioStyles_unstable: useMenuItemRadioStyles as CustomStyleHook,
  useMenuItemStyles_unstable: useMenuItemStyles as CustomStyleHook,
  useMenuListStyles_unstable: useMenuListStyles as CustomStyleHook,
  useMenuPopoverStyles_unstable: useMenuPopoverStyles as CustomStyleHook,
  useMenuSplitGroupStyles_unstable: useMenuSplitGroupStyles as CustomStyleHook,
  useMessageBarStyles_unstable: useMessageBarStyles as CustomStyleHook,
  useRadioStyles_unstable: useRadioStyles as CustomStyleHook,
  useSkeletonItemStyles_unstable: useSkeletonItemStyles as CustomStyleHook,
  useSpinnerStyles_unstable: useSpinnerStyles as CustomStyleHook,
  useSplitButtonStyles_unstable: useSplitButtonStyles as CustomStyleHook,
  useSwitchStyles_unstable: useSwitchStyles as CustomStyleHook,
  useTableCellStyles_unstable: useTableCellStyles as CustomStyleHook,
  useTableHeaderCellStyles_unstable: useTableHeaderCellStyles as CustomStyleHook,
  useTabStyles_unstable: useTabStyles as CustomStyleHook,
  useToastBodyStyles_unstable: useToastBodyStyles as CustomStyleHook,
  useToastContainerStyles_unstable: useToastContainerStyles as CustomStyleHook,
  useToastFooterStyles_unstable: useToastFooterStyles as CustomStyleHook,
  useToastStyles_unstable: useToastStyles as CustomStyleHook,
  useToastTitleStyles_unstable: useToastTitleStyles as CustomStyleHook,
  useToggleButtonStyles_unstable: useToggleButtonStyles as CustomStyleHook,
  useToolbarButtonStyles_unstable: useToolbarButtonStyles as CustomStyleHook,
  useToolbarDividerStyles_unstable: useToolbarDividerStyles as CustomStyleHook,
  useToolbarRadioButtonStyles_unstable: useToolbarRadioButtonStyles as CustomStyleHook,
  useToolbarStyles_unstable: useToolbarStyles as CustomStyleHook,
  useToolbarToggleButtonStyles_unstable: useToolbarToggleButtonStyles as CustomStyleHook,
  useTooltipStyles_unstable: useTooltipStyles as CustomStyleHook,
}
