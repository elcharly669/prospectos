import { useQuery } from '@tanstack/react-query'
import { fetchCopyMetrics } from '../lib/api'
import { queryKeys } from '../lib/query-keys'

export function useCopyMetrics() {
  return useQuery({
    queryKey: queryKeys.copyMetrics,
    queryFn: fetchCopyMetrics,
    refetchInterval: 15_000,
  })
}
