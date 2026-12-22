import { useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'

/**
 * useScreenQuery is useQuery for a screen of the stack: while another screen covers it nothing is asked
 * again, and what changed meanwhile is read when it comes back.
 */
export function useScreenQuery<
  Fetched,
  Failure = Error,
  Data = Fetched,
  Key extends QueryKey = QueryKey
>(options: UseQueryOptions<Fetched, Failure, Data, Key>) {
  const focused = useIsFocused()
  return useQuery({ ...options, subscribed: focused })
}
