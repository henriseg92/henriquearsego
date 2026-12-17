export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Chamadas à API de um painel; a sessão vai no cookie. */
export const requester = (base: string) => async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${base}/${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new ApiError(response.status, body?.error ?? "O servidor não respondeu como esperado.");
  return body;
};
