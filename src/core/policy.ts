export function retryable(status: number | null): boolean {
  return status === null || status === 408 || status === 425 || status === 429 || status >= 500;
}
export function retryDelay(attempt: number, base: number, random = Math.random): number {
  const cap = Math.min(3600000, base * 2 ** (attempt - 1));
  return Math.floor(cap / 2 + (random() * cap) / 2);
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
