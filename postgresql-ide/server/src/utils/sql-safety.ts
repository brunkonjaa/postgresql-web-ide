const READ_ONLY_KEYWORDS = new Set(['SELECT', 'WITH', 'SHOW', 'EXPLAIN', 'VALUES', 'TABLE']);
const WRITE_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'UPSERT',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'REINDEX',
  'GRANT',
  'REVOKE',
  'COMMENT',
  'VACUUM',
  'ANALYZE',
  'CALL',
  'DO',
  'COPY',
  'REFRESH',
]);

function stripComments(sql: string): string {
  let result = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        result += ch;
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }

    if (!inSingle && !inDouble && ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === '\'' && !inDouble) {
      result += ch;
      if (inSingle && next === '\'') {
        result += next;
        i += 2;
        continue;
      }
      inSingle = !inSingle;
      i += 1;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      result += ch;
      i += 1;
      continue;
    }

    result += ch;
    i += 1;
  }

  return result;
}

export function normalizeSql(sql: string): string {
  return sql.trim().replace(/\s+$/g, '');
}

export function stripTrailingSemicolon(sql: string): string {
  return normalizeSql(sql).replace(/;+\s*$/g, '');
}

export function ensureSingleStatement(sql: string): void {
  const input = stripComments(sql);
  let inSingle = false;
  let inDouble = false;
  let semicolons = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (ch === '\'' && !inDouble) {
      if (inSingle && next === '\'') {
        i += 1;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }

    if (!inSingle && !inDouble && ch === ';') {
      semicolons += 1;
    }
  }

  if (semicolons > 1) {
    throw new Error('Only a single SQL statement is allowed per execution.');
  }

  if (!stripTrailingSemicolon(input).trim()) {
    throw new Error('SQL statement is empty after normalization.');
  }
}

function getLeadingKeyword(sql: string): string {
  const stripped = stripComments(stripTrailingSemicolon(sql)).trim();
  const match = stripped.match(/^([A-Za-z]+)/);
  return match ? match[1].toUpperCase() : '';
}

export function isReadOnlyStatement(sql: string): boolean {
  return READ_ONLY_KEYWORDS.has(getLeadingKeyword(sql));
}

export function isWriteStatement(sql: string): boolean {
  return WRITE_KEYWORDS.has(getLeadingKeyword(sql));
}

export function isSelectLikeStatement(sql: string): boolean {
  const keyword = getLeadingKeyword(sql);
  return keyword === 'SELECT' || keyword === 'WITH' || keyword === 'VALUES' || keyword === 'TABLE';
}

export function hasTopLevelLimit(sql: string): boolean {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();
  return /\bLIMIT\s+\d+\b/.test(normalized);
}

export function applyRowLimit(sql: string, maxRows: number): string {
  if (!isSelectLikeStatement(sql) || hasTopLevelLimit(sql)) {
    return stripTrailingSemicolon(sql);
  }

  return `SELECT * FROM (${stripTrailingSemicolon(sql)}) AS _result_cap LIMIT ${maxRows + 1}`;
}

export function requiresDangerousConfirmation(sql: string): boolean {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();
  return (
    /\bDROP\s+TABLE\b/.test(normalized) ||
    /\bTRUNCATE\b/.test(normalized) ||
    /^\s*DELETE\s+FROM\s+[^\s]+$/i.test(stripTrailingSemicolon(sql))
  );
}

export function rejectUnsupportedStatements(sql: string): void {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();

  if (/\bCOPY\b[\s\S]*\bPROGRAM\b/.test(normalized)) {
    throw new Error('COPY ... PROGRAM is not allowed.');
  }

  if (/^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK)\b/i.test(normalized)) {
    throw new Error('Transaction control statements must use the dedicated transaction endpoints.');
  }
}
