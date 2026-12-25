export function startCurrencyService(options: { rate: number }): Promise<{
  url: string;
  close(): Promise<void>;
}>;

export function startMailSink(options: { user: string; password: string }): Promise<{
  host: string;
  port: number;
  messages(): Array<{ recipients: string[]; data: string }>;
  close(): Promise<void>;
}>;
