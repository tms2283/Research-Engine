import { APP_VERSION } from "../version";

export function getPublicConfig(host: string) {
  const port = process.env.PORT || "8787";
  const apiBaseUrl = host.includes(":") ? `http://${host}` : `http://${host}:${port}`;
  return {
    apiBaseUrl,
    aisPrefix: "/api/ais",
    version: APP_VERSION,
    omnidlUrl: process.env.OMNIDL_URL || "http://localhost:7777",
    extensionEndpoints: {
      define: `${apiBaseUrl}/api/ais/define`,
      explain: `${apiBaseUrl}/api/ais/explain`,
      humanize: `${apiBaseUrl}/api/ais/humanize`,
      detect: `${apiBaseUrl}/api/ais/detect`,
      saveSelection: `${apiBaseUrl}/api/ais/vault/save-selection`
    }
  };
}
