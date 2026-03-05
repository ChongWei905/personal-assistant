import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

type PortsConfig = {
  hub?: {
    backend?: { host?: string; port?: number };
    frontend_dev?: { host?: string; port?: number };
  };
};

function loadPortsConfig(): PortsConfig {
  const cfgPath = fileURLToPath(new URL("../config/service-ports.json", import.meta.url));
  if (!fs.existsSync(cfgPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(cfgPath, "utf-8");
    return JSON.parse(raw) as PortsConfig;
  } catch {
    return {};
  }
}

const ports = loadPortsConfig();
const frontendHost = ports.hub?.frontend_dev?.host ?? "0.0.0.0";
const frontendPort = ports.hub?.frontend_dev?.port ?? 5173;
const hubHost = ports.hub?.backend?.host ?? "127.0.0.1";
const hubPort = ports.hub?.backend?.port ?? 9100;

export default defineConfig({
  plugins: [react()],
  server: {
    port: frontendPort,
    host: frontendHost,
    proxy: {
      "/api": {
        target: `http://${hubHost}:${hubPort}`,
        changeOrigin: true
      }
    }
  }
});
