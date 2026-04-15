import { useQuery } from '@tanstack/react-query'
import { fetchEnrichStatus } from '../lib/api'
import { queryKeys } from '../lib/query-keys'
import type { EnrichStatus } from '../types/api'

interface UseEnrichStatusOptions {
    runningIntervalMs?: number
    idleIntervalMs?: number
}

export function useEnrichStatus(options?: UseEnrichStatusOptions) {
    const runningIntervalMs = options?.runningIntervalMs ?? 5_000
    const idleIntervalMs = options?.idleIntervalMs ?? 30_000

    return useQuery<EnrichStatus>({
        queryKey: queryKeys.enrichStatus,
        queryFn: fetchEnrichStatus,
        refetchInterval: (query) => {
            const data = query.state.data
            return data?.running ? runningIntervalMs : idleIntervalMs
        },
    })
}
