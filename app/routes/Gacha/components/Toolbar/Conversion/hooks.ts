import { use } from 'react'
import { ConversionContext } from './types'

export function useConversion () {
  const state = use(ConversionContext)
  if (!state) {
    throw new Error('useConversion must be used within an ConversionProvider')
  } else {
    return state
  }
}
