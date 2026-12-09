const TOKEN_KEY = 'authToken';

// Acá App.tsx nos va a registrar una función para cerrar sesión si el backend responde 401
let onUnauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorized(handler: () => void): void {
    onUnauthorizedHandler = handler;
}

export function getToken(): string | null {
    try {
        return localStorage.getItem(TOKEN_KEY);
    } catch {
        return null;
    }
}

export function setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T = any>(
    url: string,
    options: RequestInit = {},
    defaultErrorMessage = 'Error al comunicarse con el servidor'
): Promise<T> {
    const token = getToken();
    const headers = new Headers(options.headers);

    // 1. Si enviamos datos (POST/PUT), avisamos que van en JSON
    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    // 2. Si hay token guardado, lo pegamos en "Authorization: Bearer <token>"
    if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    // 3. Hacemos el pedido real al backend
    let response: Response;
    try {
        response = await fetch(url, { ...options, headers });
    } catch {
        throw new Error('Error al conectar al servidor. Por favor verifica que el backend esté corriendo.');
    }

    // 4. Leemos el JSON sin explotar si la respuesta no trajera JSON válido
    const json = await response.json().catch(() => null);

    // 5. Si el backend devolvió 401 y teníamos sesión abierta, la cerramos
    if (response.status === 401 && token) {
        clearToken();
        onUnauthorizedHandler?.();
    }

    // 6. Si hubo error, lanzamos el mensaje del backend (o el mensaje por defecto)
    if (!response.ok || json?.success === false) {
        throw new Error(json?.message || defaultErrorMessage);
    }

    // 7. Como todo tu backend responde { status, success, message, data }, devolvemos directo data
    return json?.data as T;
}