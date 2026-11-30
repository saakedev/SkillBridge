import React, { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthCallback } from '../components/auth/AuthCallback';
import { LoginPage } from '../components/auth/LoginPage';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '../contexts/AuthContext';

const origin = 'https://api.example.test';
const first = { accessToken: 'fixture-access-one', refreshToken: 'fixture-refresh-one' };
const second = { accessToken: 'fixture-access-two', refreshToken: 'fixture-refresh-two' };
const user = {
  id: 'fixture-user-id', username: 'fixture-user', email: 'fixture@example.invalid',
  createdAt: '2000-01-01T00:00:00Z', name: null, avatarUrl: null,
  profile: { userId: 'fixture-user-id', currentRole: 'Developer', targetRole: 'Engineer', experienceLevel: 'beginner', careerGoals: [] },
  skills: [],
};

const reply = (status: number, data: unknown = {}) => ({
  status, ok: status >= 200 && status < 300, json: async () => data,
} as Response);

function DashboardFixture() {
  const { request, logout, user: current } = useAuth();
  const [result, setResult] = React.useState('');
  return <>
    <h1>Dashboard for {current?.username}</h1>
    <button onClick={async () => {
      try {
        const responses = await Promise.all([request('/api/dashboard/widgets'), request('/api/dashboard/summary')]);
        setResult(responses.every(response => response.ok) ? 'Both requests completed' : 'Requests failed');
      } catch {
        setResult('Requests failed');
      }
    }}>Load protected data</button>
    <button onClick={() => { void logout(); }}>Sign out</button>
    <p>{result}</p>
  </>;
}

function mount() {
  return render(
    <StrictMode>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <Routes>
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/auth/error" element={<AuthCallback failed />} />
            <Route path="/dashboard" element={<ProtectedRoute requireProfile><DashboardFixture /></ProtectedRoute>} />
            <Route path="/onboarding" element={<ProtectedRoute><h1>Set up profile</h1></ProtectedRoute>} />
            <Route path="/login" element={<h1>Sign in</h1>} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>
  );
}

beforeEach(() => {
  process.env.REACT_APP_AUTH_API_ORIGIN = origin;
  (global.fetch as jest.Mock).mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  delete process.env.REACT_APP_AUTH_API_ORIGIN;
  window.history.replaceState(null, '', '/');
});

test('consumes the cookie once, rotates through one refresh, and logs out using the rotated session', async () => {
  const paths: string[] = [];
  let exchanges = 0;
  let rotations = 0;
  let logouts = 0;
  const fixture = global.fetch as jest.Mock;
  fixture.mockImplementation(async (input: string, options: RequestInit) => {
    const url = new URL(input);
    expect(url.origin).toBe(origin);
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
    paths.push(url.pathname);
    const bearer = new Headers(options.headers).get('Authorization');

    switch (url.pathname) {
      case '/api/auth/exchange':
        exchanges++;
        expect(window.location.search + window.location.hash).toBe('');
        expect(options).toMatchObject({ method: 'POST', credentials: 'include' });
        expect(bearer).toBeNull();
        expect(options.body).toBeUndefined();
        return exchanges === 1 ? reply(200, { ...first, user }) : reply(401);
      case '/api/auth/me':
        expect(bearer).toBe('Bearer ' + first.accessToken);
        return reply(200, user);
      case '/api/dashboard/widgets':
      case '/api/dashboard/summary':
        return reply(bearer === 'Bearer ' + second.accessToken ? 200 : 401);
      case '/api/auth/refresh':
        rotations++;
        expect(options.method).toBe('POST');
        expect(JSON.parse(String(options.body))).toEqual({ refreshToken: first.refreshToken });
        expect(bearer).toBeNull();
        return rotations === 1 ? reply(200, { ...second, user }) : reply(401);
      case '/api/auth/logout':
        logouts++;
        expect(options.method).toBe('POST');
        expect(bearer).toBe('Bearer ' + second.accessToken);
        expect(JSON.parse(String(options.body))).toEqual({ refreshToken: second.refreshToken });
        return reply(200);
      default:
        throw new Error('Unexpected fixture request');
    }
  });

  window.history.replaceState(null, '', '/auth/callback?token=obsolete-fixture&refresh=obsolete-fixture#obsolete');
  mount();
  expect(await screen.findByRole('heading', { name: 'Dashboard for fixture-user' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/dashboard');
  expect(exchanges).toBe(1);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(first.accessToken);

  fireEvent.click(screen.getByRole('button', { name: 'Load protected data' }));
  expect(await screen.findByText('Both requests completed')).toBeInTheDocument();
  expect(rotations).toBe(1);
  expect(paths.filter(path => path.startsWith('/api/dashboard/'))).toHaveLength(4);

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  expect(logouts).toBe(1);
  expect(window.location.pathname).toBe('/login');
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(second.refreshToken);
});

test('routes an incomplete GitHub profile to onboarding after a clean callback', async () => {
  const fixture = global.fetch as jest.Mock;
  fixture.mockImplementation(async (input: string) =>
    input.endsWith('/api/auth/exchange')
      ? reply(200, { ...first, user })
      : reply(200, { ...user, profile: { ...user.profile, targetRole: null } })
  );
  window.history.replaceState(null, '', '/auth/callback');
  mount();
  expect(await screen.findByRole('heading', { name: 'Set up profile' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/onboarding');
});

test('a denied OAuth callback clears query and hash without exchanging or reflecting them', async () => {
  window.history.replaceState(null, '', '/auth/error?message=fixture-sensitive-value#unused');
  mount();
  expect(await screen.findByText('GitHub authentication failed. Please try again.')).toBeInTheDocument();
  await waitFor(() => expect(window.location.search + window.location.hash).toBe(''));
  expect(screen.queryByText('fixture-sensitive-value')).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('GitHub sign-in requires an explicit authenticated API origin', () => {
  delete process.env.REACT_APP_AUTH_API_ORIGIN;
  render(<LoginPage />);
  expect(screen.getByRole('button', { name: 'Connect GitHub & Start Free' })).toBeDisabled();
  expect(global.fetch).not.toHaveBeenCalled();
});
