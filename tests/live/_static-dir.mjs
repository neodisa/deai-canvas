/**
 * Статика зібраної теки (так, як `publish/` лежить у Vercel) на порту, який ОС щойно сама вибрала вільним (`python3 -m http.server 0`).
 * Сталий номер тут не годиться: верх смуг живих тестів лежить у діапазоні, з якого система роздає порти будь-кому, і чужа програма його займала.
 */
import { spawn } from "node:child_process";

export async function staticServer(root) {
  const child = spawn("python3", ["-u", "-m", "http.server", "0", "--bind", "127.0.0.1", "-d", root], { stdio: ["ignore", "pipe", "ignore"] });
  const port = await new Promise((resolve, reject) => {
    let said = "";
    const fail = () => { child.kill(); reject(new Error("статичний сервер превʼю не піднявся")); };
    const timer = setTimeout(fail, 15000);
    child.once("exit", () => { clearTimeout(timer); fail(); });
    child.stdout.on("data", (chunk) => {
      said += chunk;
      const m = /port (\d+)/.exec(said);                 // «Serving HTTP on 127.0.0.1 port N …»
      if (m) { clearTimeout(timer); child.removeAllListeners("exit"); resolve(Number(m[1])); }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const res = await fetch(`${base}/manifest.json`).catch(() => null);
  if (!res?.ok) { child.kill(); throw new Error("статичний сервер превʼю не віддає manifest.json"); }
  return { child, base };
}
