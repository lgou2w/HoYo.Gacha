import { useMemo } from 'react'
import { Toaster, ToasterProps, tokens } from '@fluentui/react-components'
import { WebviewVersion } from '@/api/App'
import { useEnvironment } from '@/contexts/Environment/hooks'
import useNotifier from '@/routes/Root/hooks/useNotifier'
import { NavbarWidth, TitleBarHeight } from './types'

export interface NotifierProps {
  toasterId: string
  position?: ToasterProps['position']
}

export default function Notifier (props: NotifierProps) {
  const { toasterId, position } = props

  const env = useEnvironment()
  const offset = useMemo(
    () => WebviewVersion.isSupportedFluentOverlay(env.webviewVersion)
      ? OverlayOffset
      : DefaultOffset,
    [env.webviewVersion],
  )

  useNotifier(props.toasterId)

  return (
    <Toaster
      toasterId={toasterId}
      position={position}
      offset={offset}
    />
  )
}

function makeOffset (endExtra: string): ToasterProps['offset'] {
  // FIXME: String is working, should it be an inline css property
  return ({
    'top-start': {
      vertical: TitleBarHeight as unknown as number,
      horizontal: `calc(${NavbarWidth} + ${tokens.spacingHorizontalL})` as unknown as number,
    },
    top: {
      vertical: TitleBarHeight as unknown as number,
    },
    'top-end': {
      vertical: TitleBarHeight as unknown as number,
      horizontal: `calc(${tokens.spacingHorizontalL} + ${endExtra})` as unknown as number,
    },
    'bottom-start': {
      vertical: tokens.spacingHorizontalL as unknown as number,
      horizontal: `calc(${NavbarWidth} + ${tokens.spacingHorizontalL})` as unknown as number,
    },
    bottom: {
      vertical: tokens.spacingHorizontalL as unknown as number,
    },
    'bottom-end': {
      vertical: tokens.spacingHorizontalL as unknown as number,
      horizontal: `calc(${tokens.spacingHorizontalL} + ${endExtra})` as unknown as number,
    },
  })
}

// Default WebView2 (no Fluent overlay support) needs the extra 16px
const DefaultOffset = makeOffset('16px')

// Fluent overlay supported: end positions don't need the extra 16px
const OverlayOffset = makeOffset('0px')
