import type { FoodLog } from './types'

/** From another app (Health Connect, Apple Health, or Build With Science read on the phone): changed there, not here. */
export const isSynced = (e: Pick<FoodLog, 'source' | 'origin'>) =>
  e.source === 'health_connect' || e.source === 'apple_health' || (e.source === 'import' && Boolean(e.origin))
