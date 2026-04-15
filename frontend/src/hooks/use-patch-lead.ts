import { useMutation, useQueryClient } from '@tanstack/react-query'
import { patchLead } from '../lib/api'
import { queryKeys } from '../lib/query-keys'
import type { LeadPatch } from '../types/api'

export function usePatchLead(leadKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (body: LeadPatch) => patchLead(leadKey, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.lead(leadKey) }),
        queryClient.invalidateQueries({ queryKey: ['leads'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
        queryClient.invalidateQueries({ queryKey: queryKeys.copyMetrics }),
      ])
    },
  })
}
