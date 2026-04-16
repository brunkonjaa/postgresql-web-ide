import bcrypt from 'bcryptjs';
import type { AuthUser, LoginBody, UserRole } from '../types/auth';

interface StoredUser extends AuthUser {
  passwordHash: string;
}

const users: StoredUser[] = [
  {
    id: 'readonly',
    username: 'readonly',
    passwordHash: bcrypt.hashSync('ReadonlyPass123!', 10),
    role: 'read_only',
  },
  {
    id: 'admin',
    username: 'admin',
    passwordHash: bcrypt.hashSync('AdminPass123!', 10),
    role: 'read_write',
  },
];

export async function authenticateUser(credentials: LoginBody): Promise<AuthUser | null> {
  const username = credentials.username.trim().toLowerCase();
  const user = users.find((entry) => entry.username.toLowerCase() === username);

  if (!user) {
    return null;
  }

  const validPassword = await bcrypt.compare(credentials.password, user.passwordHash);
  if (!validPassword) {
    return null;
  }

  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

export function isWriteRole(role: UserRole): boolean {
  return role === 'read_write';
}
