import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { saveOnboardingCompleted, saveUserName } from '../utils/localStorage';
import { apiUrl } from '../utils/api';

export interface User {
  id: string;
  name: string;
  email: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: { email: string; password?: string }) => Promise<void>;
  register: (credentials: { name: string; email: string; password?: string }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_USER_KEY = 'kafx_auth_user';
const AUTH_TOKEN_KEY = 'myfxjournal_jwt';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    try {
      const storedToken = localStorage.getItem(AUTH_TOKEN_KEY);
      const storedUser = localStorage.getItem(AUTH_USER_KEY);

      if (storedToken && storedUser) {
        const parsedUser = JSON.parse(storedUser) as User;
        setUser(parsedUser);
        setToken(storedToken);
      }
    } catch {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = async ({ email, password }: { email: string; password?: string }) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await fetch(apiUrl('/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: password || '' }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Email atau password salah.');
      }

      const derivedName = cleanEmail.split('@')[0] || 'Operator';
      const formattedName = derivedName.charAt(0).toUpperCase() + derivedName.slice(1);
      const authedUser: User = {
        id: data.user?.id || 'usr_' + Date.now(),
        name: data.user?.name || formattedName,
        email: data.user?.email || cleanEmail,
      };

      setUser(authedUser);
      setToken(data.token);

      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(authedUser));
      saveUserName(authedUser.name);
      saveOnboardingCompleted(true);
    } catch (err: any) {
      console.error('Login failed:', err);
      throw err;
    }
  };

  const register = async ({ name, email, password }: { name: string; email: string; password?: string }) => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await fetch(apiUrl('/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          password: password || '',
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Pendaftaran akun gagal.');
      }
    } catch (err: any) {
      console.error('Registration failed:', err);
      throw err;
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
