import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

// Only enabled by npm run dev:rocketpy. No paths or commands come from HTTP.
export function rocketpyServer() {
  let busy = false;
  return {
    name: "local-rocketpy",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/rocketpy", async (req, res) => {
        const { host, origin } = req.headers;
        const loopback = req.socket.remoteAddress === "127.0.0.1";
        if (!loopback || !/^127\.0\.0\.1:\d+$/.test(host) || origin !== "http://" + host ||
            req.method !== "POST" || req.headers["x-flight-model"] !== "latest") {
          return res.writeHead(403).end();
        }
        if (busy) return res.writeHead(409).end("Simulation already running.");
        busy = true;
        let directory;
        try {
          directory = await mkdtemp(join(tmpdir(), "find-my-rocket-"));
          const output = join(directory, "flight.json");
          await promisify(execFile)("uv", ["run", "scripts/simulate.py", "--latest", "--output", output],
            { cwd:server.config.root, timeout:120000 });
          const profile = await readFile(output);
          res.writeHead(200, { "Content-Type":"application/json", "Cache-Control":"no-store" }).end(profile);
        } catch (error) {
          server.config.logger.error(error.message);
          res.writeHead(500).end("RocketPy failed. Check the terminal, uv and the latest Mission Control configuration.");
        } finally {
          busy = false;
          if (directory) await rm(directory, { recursive:true, force:true });
        }
      });
    },
  };
}
