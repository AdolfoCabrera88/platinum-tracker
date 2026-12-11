import { createContext, useState, useEffect, useContext, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, setUnauthorizedHandler } from '../api';

const AuthContext = createContext();

export const AuthProvider =({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const userRef = useRef(user);

    useEffect(() => {
        userRef.current = user;
    }, [user]);

    // Runs once when the app first loads. Asks the backend "who am I,
    // based on my cookie" — this is what survives a page refresh.
    useEffect(() => {
        async function checkSession() {
            try {
                const res = await apiFetch('/auth/me');
                if (!res.ok) { 
                    setUser(null);
                    return; // stop here — don't fall through to res.json()
                 }
                const data = await res.json();
                setUser(data.user);
            } catch (err) {
                setUser(null);
            } finally {
                setLoading(false);
            }
    }
    checkSession();
    }, []);

    const navigate = useNavigate();

        useEffect(() => {
            setUnauthorizedHandler(() => {
                if (!userRef.current) {
                    return;
                }

                userRef.current = null
                setUser(null);

                navigate('/login', {
                    replace: true,
                    state: { from: window.location.pathname + window.location.search },
                });
            });
            return () => setUnauthorizedHandler(null);
        }, [navigate]);

    async function login(username, password) {
        try {
            const res = await apiFetch(`/auth/login`, {
                method: 'POST',
                body: { username, password },
            });

            if (!res.ok) {
                if (res.status === 429) {
                    throw new Error(
                        'Too many attempts. Please wait 15 minutes and try again.'
                    );
                }

                const errData = await res.json().catch(() => ({}));

                throw new Error(errData.error || 'Login failed');
            }

            const data = await res.json();
            setUser(data.user);
        } catch (err) {
            if (err instanceof TypeError) {
                throw new Error("Can't reach the server. Try again.");
            }

            throw err;
        }
    }

    async function register(username, email, password) {
        try {
            const res = await apiFetch(`/auth/register`, {
                method: 'POST',
                body: { username, email, password },
            });

            if (!res.ok) {
                if (res.status === 429) {
                    throw new Error(
                        'Too many attempts. Please wait 15 minutes and try again.'
                    );
                }

                const errData = await res.json().catch(() => ({}));

                if (Array.isArray(errData.errors)) {
                    const error = new Error('Registration validation failed');
                    error.messages = errData.errors.map(e => e.msg);
                    throw error;
                }

                throw new Error(errData.error || 'Registration failed');
            }

            const data = await res.json();
            setUser(data.user);
        } catch (err) {
            if (err instanceof TypeError) {
                throw new Error("Can't reach the server. Try again.");
            }

            throw err;
        }
    }

    async function logout() {
        try {
            const res = await apiFetch(`/auth/logout`, {
                method: 'POST'
            });

            if (!res.ok) {
                throw new Error('Logout request failed');
            }
        } catch (err) {
            console.error(err);
        } finally {
            setUser(null);
        }
    }

    return (
        <AuthContext.Provider value={{ user, login, logout, register, loading }}>
            {children}
        </AuthContext.Provider>
    );
};

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

export default AuthContext;