import type { ClientConnectionRpc } from '@deepseek-ai/dsh-client-connection/client';
type RequestData = Record<string, unknown>;
export type ClientApi = <T>(method: string, data?: RequestData, signal?: AbortSignal) => Promise<T>;
export function createApi(connection: ClientConnectionRpc): ClientApi {
    return async function request<T>(method: string, data: RequestData = {}, signal?: AbortSignal): Promise<T> {
        const result = await connection.call('/api', 'joyhouse-workos/call', { method, params: data }, signal);
        if (!result.ok)
            throw new Error(result.error.message);
        return result.value as T;
    };
}
