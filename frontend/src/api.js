import { API_URL } from './config';

let onUnauthorized = null;

export const setUnauthorizedHandler = (handler) => {
    onUnauthorized = handler;
};

export async function apiFetch(path, options = {}) {
    const {
        body,
        headers = {},
        ...rest
    } = options;

    const isAuthRoute =
        path === '/auth/login' ||
        path === '/auth/register' ||
        path === '/auth/me' ||
        path === '/auth/logout';

    const response = await fetch(`${API_URL}${path}`, {
        ...rest,
        credentials: 'include',
        headers: {
            ...(body !== undefined
                ? { 'Content-Type': 'application/json' }
                : {}),
            ...headers
        },
        ...(body !== undefined
            ? { body: JSON.stringify(body) }
            : {})
    });

    if (
        response.status === 401 &&
        !isAuthRoute &&
        onUnauthorized
    ) {
        onUnauthorized();
    }

    return response;
}