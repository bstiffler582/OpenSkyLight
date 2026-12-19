import type { IpcChannel } from './contract'

/**
 * The ONLY channels the companion HTTP API will dispatch. Everything else
 * (settings, auth, google, camera, screensaver, updater…) returns 404 even
 * with a valid bearer token — a paired phone edits family data, it does not
 * administer the kiosk. (Issuing the token required the parent PIN, so family
 * admin like star adjustments is allowed; device settings are not.)
 */
export const COMPANION_CHANNELS: ReadonlySet<IpcChannel> = new Set<IpcChannel>([
  'lists:getAll',
  'lists:create',
  'lists:update',
  'lists:delete',
  'listItems:add',
  'listItems:toggle',
  'listItems:delete',
  'listItems:clearChecked',
  'meals:list',
  'meals:set',
  'chores:list',
  'chores:create',
  'chores:update',
  'chores:delete',
  'chores:getDay',
  'chores:complete',
  'chores:uncomplete',
  'stars:balances',
  'stars:adjust',
  'starCharts:list',
  'starCharts:create',
  'starCharts:update',
  'starCharts:delete',
  'starCharts:mark',
  'starCharts:unmark',
  'starCharts:reset',
  'rewards:redemptions',
  'rewards:grant',
  'rewards:deny',
  'events:getOccurrences',
  'events:get',
  'events:create',
  'events:update',
  'events:delete',
  'calendars:list',
  'people:list',
  'settings:calendarPrefs'
])
