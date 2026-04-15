import { useQuery } from '@tanstack/react-query'
import { fetchStats } from '../lib/api'
import { queryKeys } from '../lib/query-keys'

export function useDashboardStats() {
  return useQuery({
    queryKey: queryKeys.stats,
    queryFn: fetchStats,
  })
}
