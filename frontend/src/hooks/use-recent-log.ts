import { useQuery } from '@tanstack/react-query'
import { fetchRecentLog } from '../lib/api'
import { queryKeys } from '../lib/query-keys'

export function useRecentLog(lineCount = 120) {
  return useQuery({
    queryKey: queryKeys.recentLog(lineCount),
    queryFn: () => fetchRecentLog(lineCount),
  })
}
