import { useInfiniteQuery } from '@tanstack/react-query'
import { fetchLeads } from '../lib/api'
import { queryKeys } from '../lib/query-keys'

export function useLeads(params: { search: string; status: string; sort_by?: string; has_web?: string; has_fb?: string; has_ig?: string }) {
  return useInfiniteQuery({
    queryKey: queryKeys.leads(params),
    queryFn: ({ pageParam = 0 }) => fetchLeads({ ...params, pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      // If we got fewer than 50 leads, we're at the end
      if (lastPage.leads.length < 50) return undefined
      return lastPage.offset + 50
    },
  })
}
