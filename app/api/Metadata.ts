import { AccountBusiness } from './Account'
import { declareCommand } from './command'

const MetadataCommands = {
  hash:
    declareCommand<undefined, string>('business_metadata_hash'),

  locales:
    declareCommand<{ business: AccountBusiness }, string[] | null>('business_metadata_locales'),

  items:
    declareCommand<{ business: AccountBusiness, category: string }, number[] | null>('business_metadata_items'),
} as const

Object.freeze(MetadataCommands)

export default MetadataCommands

declare global {
  /**
   * @deprecated For devtools only, do not use in code.
   */
  var __METADATA_COMMANDS__: typeof MetadataCommands
}

if (!globalThis.__METADATA_COMMANDS__) {
  globalThis.__METADATA_COMMANDS__ = MetadataCommands
}
