import { FormEvent, useState } from 'react';
import { api, ApiError } from '../../api/api';
import { useAuthStore } from '../../stores/auth-store';

export default function LoginForm() {
  const setSession = useAuthStore((state) => state.setSession);
  const setStatus = useAuthStore((state) => state.setStatus);
  const setError = useAuthStore((state) => state.setError);
  const error = useAuthStore((state) => state.error);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('AdminPass123!');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('loading');
    setError(null);

    try {
      const response = await api.login(username.trim(), password);
      setSession(response.token, response.user);
    } catch (errorValue) {
      const message = errorValue instanceof ApiError ? errorValue.message : 'Unable to sign in';
      setError(message);
      setStatus('unauthenticated');
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-header">
          <h1>PostgreSQL IDE</h1>
          <p>Sign in to inspect schemas, run SQL, and work toward phases 15 through 17.</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Username</span>
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>

          {error ? <div className="form-error">{error}</div> : null}

          <button className="primary-button" type="submit">
            Sign in
          </button>
        </form>
      </div>
    </div>
  );
}
