// Attende che un URL risponda (e2e: l'istanza B parte dopo la build fatta da A).
// Usa node:http e lascia terminare il processo da solo: su Windows un
// process.exit() subito dopo fetch() può far fallire un assert di libuv.
import http from "node:http";

const url = process.argv[2];
const until = Date.now() + Number(process.argv[3] ?? 300_000);

function probe() {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2_000 }, (res) => {
      res.resume();
      res.on("end", () => resolve(true));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(false));
  });
}

let ok = false;
while (!ok && Date.now() < until) {
  ok = await probe();
  if (!ok) await new Promise((r) => setTimeout(r, 500));
}
if (!ok) {
  console.error(`timeout: ${url} non risponde`);
  process.exitCode = 1;
}
