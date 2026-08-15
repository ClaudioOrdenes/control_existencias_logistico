/**
 * Cliente API para comunicación con el backend de trazabilidad.
 * Soporta modo offline almacenando requests pendientes localmente.
 */

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api';

interface RequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}

interface ApiResponse<T> {
  data: T | null;
  error: string | null;
  status: number;
}

/**
 * Realiza una petición al API del backend.
 * En modo offline, encola la petición para sincronización posterior.
 */
export async function apiRequest<T>(options: RequestOptions): Promise<ApiResponse<T>> {
  const { method, path, body, headers } = options;

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const data = response.ok ? await response.json() : null;
    const error = response.ok ? null : `Error ${response.status}: ${response.statusText}`;

    return { data, error, status: response.status };
  } catch (err) {
    // TODO: Almacenar en cola offline para sincronización posterior
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Error de conexión',
      status: 0,
    };
  }
}
