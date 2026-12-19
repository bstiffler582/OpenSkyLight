import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  ChoreCreateInput,
  ChoreUpdateInput,
  EventCreateInput,
  EventDeleteInput,
  EventUpdateInput,
  MealSlotKind,
  StarChartCreateInput,
  StarChartUpdateInput,
  Weekday
} from '@shared/types'
import { rpc } from './client'

/** Phone tabs get suspended constantly — focus/reconnect refetch is the real
 * freshness mechanism; the 20s interval covers a phone left on the counter. */
const LIVE = { refetchInterval: 20_000, refetchOnWindowFocus: true, refetchOnReconnect: true } as const

export function usePeople() {
  return useQuery({ queryKey: ['people'], queryFn: () => rpc('people:list', undefined), ...LIVE })
}

export function useLists() {
  return useQuery({ queryKey: ['lists'], queryFn: () => rpc('lists:getAll', undefined), ...LIVE })
}

export function useMeals() {
  return useQuery({
    queryKey: ['meals'],
    queryFn: () => rpc('meals:list', undefined),
    ...LIVE
  })
}

export function useChoresDay(date: string) {
  return useQuery({ queryKey: ['choresDay', date], queryFn: () => rpc('chores:getDay', { date }), ...LIVE })
}

export function useChores() {
  return useQuery({ queryKey: ['chores'], queryFn: () => rpc('chores:list', undefined), ...LIVE })
}

export function useBalances() {
  return useQuery({ queryKey: ['balances'], queryFn: () => rpc('stars:balances', undefined), ...LIVE })
}

export function useOccurrences(start: string, end: string, enabled = true) {
  return useQuery({
    queryKey: ['occurrences', start, end],
    enabled,
    queryFn: () => rpc('events:getOccurrences', { start, end }),
    ...LIVE
  })
}

export function useCalendarPrefs() {
  return useQuery({ queryKey: ['calendarPrefs'], queryFn: () => rpc('settings:calendarPrefs', undefined), ...LIVE })
}

export function useCalendars() {
  return useQuery({ queryKey: ['calendars'], queryFn: () => rpc('calendars:list', undefined), ...LIVE })
}

/** Full event row (location, recurrence) for the editor. */
export function useEventDetail(id: string | null) {
  return useQuery({
    queryKey: ['event', id],
    queryFn: () => rpc('events:get', { id: id! }),
    enabled: id !== null
  })
}

export function useEventMutations() {
  const keys = [['occurrences'], ['event']]
  return {
    create: useInvalidatingMutation((input: EventCreateInput) => rpc('events:create', input), keys),
    update: useInvalidatingMutation((input: EventUpdateInput) => rpc('events:update', input), keys),
    remove: useInvalidatingMutation((input: EventDeleteInput) => rpc('events:delete', input), keys)
  }
}

export function useInvalidatingMutation<TInput, TOutput>(
  fn: (input: TInput) => Promise<TOutput>,
  keys: string[][]
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of keys) void queryClient.invalidateQueries({ queryKey: key })
    }
  })
}

export function useListMutations() {
  const keys = [['lists']]
  return {
    create: useInvalidatingMutation(
      (input: { name: string; color: string; kind: 'grocery' | 'todo' | 'custom' }) => rpc('lists:create', input),
      keys
    ),
    addItem: useInvalidatingMutation((input: { listId: string; text: string }) => rpc('listItems:add', input), keys),
    toggleItem: useInvalidatingMutation((input: { id: string }) => rpc('listItems:toggle', input), keys),
    clearChecked: useInvalidatingMutation((input: { listId: string }) => rpc('listItems:clearChecked', input), keys)
  }
}

export function useMealMutations() {
  return {
    set: useInvalidatingMutation(
      (input: { weekday: Weekday; slot: MealSlotKind; text: string | null }) =>
        rpc('meals:set', input),
      [['meals']]
    )
  }
}

export function useRedemptions() {
  return useQuery({ queryKey: ['redemptions'], queryFn: () => rpc('rewards:redemptions', undefined), ...LIVE })
}

export function useRedemptionMutations() {
  const keys = [['redemptions'], ['balances']]
  return {
    grant: useInvalidatingMutation((input: { redemptionId: string }) => rpc('rewards:grant', input), keys),
    deny: useInvalidatingMutation((input: { redemptionId: string }) => rpc('rewards:deny', input), keys)
  }
}

export function useStarMutations() {
  return {
    adjust: useInvalidatingMutation(
      (input: { personId: string; delta: number }) => rpc('stars:adjust', input),
      [['balances']]
    )
  }
}

export function useStarCharts() {
  return useQuery({ queryKey: ['starCharts'], queryFn: () => rpc('starCharts:list', undefined), ...LIVE })
}

export function useStarChartMutations() {
  const keys = [['starCharts'], ['balances']]
  return {
    create: useInvalidatingMutation((input: StarChartCreateInput) => rpc('starCharts:create', input), keys),
    update: useInvalidatingMutation((input: StarChartUpdateInput) => rpc('starCharts:update', input), keys),
    remove: useInvalidatingMutation((input: { id: string }) => rpc('starCharts:delete', input), keys),
    mark: useInvalidatingMutation((input: { id: string }) => rpc('starCharts:mark', input), keys),
    unmark: useInvalidatingMutation((input: { id: string }) => rpc('starCharts:unmark', input), keys),
    reset: useInvalidatingMutation((input: { id: string }) => rpc('starCharts:reset', input), keys)
  }
}

export function useChoreMutations() {
  const keys = [['choresDay'], ['chores'], ['balances']]
  return {
    create: useInvalidatingMutation((input: ChoreCreateInput) => rpc('chores:create', input), keys),
    update: useInvalidatingMutation((input: ChoreUpdateInput) => rpc('chores:update', input), keys),
    remove: useInvalidatingMutation((input: { id: string }) => rpc('chores:delete', input), keys),
    complete: useInvalidatingMutation((input: { choreId: string; date: string }) => rpc('chores:complete', input), keys),
    uncomplete: useInvalidatingMutation(
      (input: { choreId: string; date: string }) => rpc('chores:uncomplete', input),
      keys
    )
  }
}
