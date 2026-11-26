function formatMessage(level: string, message: string): string {
  return `[${new Date().toISOString()}] [${level}] ${message}`;
}

export const logger = {
  info(message: string): void {
    console.log(formatMessage('INFO', message));
  },
  warn(message: string): void {
    console.warn(formatMessage('WARN', message));
  },
  error(message: string, error?: unknown): void {
    console.error(formatMessage('ERROR', message), error ?? '');
  },
};
