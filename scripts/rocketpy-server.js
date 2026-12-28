import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

// Keep the prepared environment and vehicle resident between telemetry updates.
function worker(cwd) {
  const child = spawn("uv", ["run", "scripts/simulate.py", "--latest", "--worker"],
    { cwd, stdio:["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input:child.stdout })[Symbol.asyncIterator]();
  const stop = () => child.kill();
  child.on("error", stop);
  child.stdin.on("error", stop);
  return {
    id:randomUUID(), stop,
    async read(state) {
      const timer = setTimeout(stop, state ? 10000 : 120000);
      try {
        if (state) child.stdin.write(JSON.stringify(state) + "\n");
        const { value } = await lines.next();
        return JSON.parse(value);
      } finally { clearTimeout(timer); }
    },
  };
}

export function rocketpyServer() {
  let solver, busy = false;
  return {
    name:"local-rocketpy",
    apply:"serve",
    configureServer(server) {
      server.httpServer?.once("close", () => solver?.stop());
      server.middlewares.use("/api/rocketpy", async (req, res) => {
        const { host, origin } = req.headers;
        const id = req.headers["x-flight-model"];
        if (req.socket.remoteAddress !== "127.0.0.1" || !/^127\.0\.0\.1:\d+$/.test(host) ||
            origin !== "http://" + host || req.method !== "POST" || !id) return res.writeHead(403).end();
        if (busy) return res.writeHead(409).end("Simulation already running.");
        busy = true;
        try {
          let state;
          if (id === "latest") {
            solver?.stop();
            solver = worker(server.config.root);
          } else {
            if (id !== solver?.id) return res.writeHead(410).end("Reload Mission Control setup.");
            let body = "";
            for await (const chunk of req) {
              body += chunk;
              if (body.length > 512) return res.writeHead(413).end();
            }
            try { state = JSON.parse(body); } catch { return res.writeHead(400).end(); }
            if (!Array.isArray(state) || state.length !== 7 || !state.every(Number.isFinite)) return res.writeHead(400).end();
          }
          const result = await solver.read(state);
          if (!result) return res.writeHead(422).end("No solution");
          res.writeHead(200, { "Content-Type":"application/json", "Cache-Control":"no-store", "x-flight-model":solver.id })
            .end(JSON.stringify(result));
        } catch (error) {
          solver?.stop();
          solver = null;
          server.config.logger.error(error.message);
          res.writeHead(500).end("RocketPy failed. Check the terminal, uv and the latest Mission Control configuration.");
        } finally { busy = false; }
      });
    },
  };
}
