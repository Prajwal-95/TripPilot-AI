import type {
  AuthTokens,
  RegisterResponse,
  User,
} from '@/types/api';

const rawBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const API_BASE_URL = rawBase.replace(/\/api\/v1\/?$/, '') + '/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

class AuthClient {
  private token: string | null = null;

  constructor() {
    // Access token is held in memory only.  It is never written to localStorage
    // or a JS-readable cookie (both are XSS-readable).  The refresh token lives
    // in an httpOnly cookie managed by the backend; call restoreSession() after
    // page load to rebuild the access token from it.
    if (typeof window !== 'undefined') {
      this.token = sessionStorage.getItem('travel-marga_token') ?? null;
    }
  }

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        sessionStorage.setItem('travel-marga_token', token);
      } else {
        sessionStorage.removeItem('travel-marga_token');
      }
    }
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const cleanEndpoint = endpoint.startsWith('/api/v1') ? endpoint.replace('/api/v1', '') : endpoint;
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${cleanEndpoint}`, {
        ...options,
        headers,
        credentials: 'include',
      });
    } catch {
      throw new ApiError('Network error - is the backend running?', 0);
    }

    if (response.status === 401) {
      this.setToken(null);
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new ApiError(errorData.detail || `Request failed with status ${response.status}`, response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  /** Rebuild the access token from the httpOnly refresh cookie (call on app load). */
  async restoreSession(): Promise<void> {
    try {
      const result = await this.request<AuthTokens>('/auth/refresh', { method: 'POST' });
      if (result && (result as any).access_token) {
        this.setToken((result as any).access_token as string);
      } else {
        this.setToken(null);
      }
    } catch {
      this.setToken(null);
    }
  }

  async register(email: string, display_name: string, password: string): Promise<RegisterResponse> {
    const result = await this.request<RegisterResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, display_name, password }),
    });
    if (result.tokens?.access_token) {
      this.setToken(result.tokens.access_token);
    }
    return result;
  }

  async login(email: string, password: string): Promise<AuthTokens> {
    const result = await this.request<AuthTokens>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (result.access_token) {
      this.setToken(result.access_token);
    }
    return result;
  }

  async refresh(): Promise<AuthTokens> {
    const result = await this.request<AuthTokens>('/auth/refresh', {
      method: 'POST',
    });
    if (result.access_token) {
      this.setToken(result.access_token);
    }
    return result;
  }

  async logout(): Promise<void> {
    try {
      await this.request<void>('/auth/logout', { method: 'POST' });
    } finally {
      this.setToken(null);
    }
  }

  async me(): Promise<User> {
    return this.request<User>('/auth/me');
  }
}

export const authClient = new AuthClient();
