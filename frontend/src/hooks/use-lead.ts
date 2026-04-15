import { useQuery } from '@tanstack/react-query'
import { fetchLead } from '../lib/api'
import { queryKeys } from '../lib/query-keys'

export function useLead(leadKey: string) {
  return useQuery({
    queryKey: queryKeys.lead(leadKey),
    queryFn: () => fetchLead(leadKey),
    enabled: Boolean(leadKey),
  })
}
