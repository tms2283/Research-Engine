export function tavilySearchFixture(title = "Fixture Web Result", url = "https://example.test/fixture") {
  return {
    results: [
      {
        title,
        url,
        content: "Deterministic fixture content for provider tests."
      }
    ]
  };
}

export function htmlFixture(articleText: string) {
  return `<html><body><article>${articleText}</article></body></html>`;
}

export function mockTextResponse(body: string, options?: {
  status?: number;
  redirected?: boolean;
  url?: string;
  contentType?: string;
  contentLength?: number;
}) {
  return {
    ok: (options?.status ?? 200) >= 200 && (options?.status ?? 200) < 300,
    status: options?.status ?? 200,
    redirected: options?.redirected ?? false,
    url: options?.url ?? "https://example.test/resource",
    headers: new Headers({
      "content-type": options?.contentType ?? "text/html; charset=utf-8",
      ...(typeof options?.contentLength === "number" ? { "content-length": String(options.contentLength) } : {})
    }),
    text: async () => body
  } as unknown as Response;
}
