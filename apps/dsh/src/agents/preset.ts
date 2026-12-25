import { getExpertProfile } from '@metaontic/media-prompts'
import { createProfileApply } from './register.js'
export { inject } from './register.js'

export function createExpertApply(id: string) {
  return createProfileApply(getExpertProfile(id))
}
