// A small stand-in for the Tailscale program, for tests only: it is handed over as a function, and answers the few commands Lume has. Anything else is an error,
// so a command that should not exist fails the test. The form of its answers is that of Tailscale 1.106.
export function standIn(more = {}) {
  const t = { installed: true, state: "Running", host: "localhost", certs: true, phone: true, serve: {}, delay: 0, refuse: "", hang: "", said: [], odd: [], going: 0, most: 0, ...more };
  const entry = port => ({ Handlers: { "/": { Proxy: `http://127.0.0.1:${port}` } } }), fine = out => ({ ok: true, late: false, out, err: "" }), bad = err => ({ ok: false, late: false, out: "", err });
  t.ours = port => { ((t.serve.TCP ||= {})[port] = { HTTPS: true }); ((t.serve.Web ||= {})[`${t.host}:${port}`] = entry(port)); };
  t.ports = () => Object.keys(t.serve.TCP || {}).map(Number);
  t.commands = () => t.said.filter(a => a[0] === "serve" && a[1] !== "status").map(a => a.join(" "));
  t.run = async (args, ms) => {
    const said = args.join(" "); t.said.push(args); t.most = Math.max(t.most, ++t.going);
    try {
      if (t.delay) await new Promise(y => setTimeout(y, t.delay)); if (t.before) await t.before(said); if (!t.installed) return { none: true };
      if (t.hang && said.includes(t.hang)) { await new Promise(y => setTimeout(y, Math.min(ms, 60))); return { ok: false, late: true, out: t.hanging || "", err: "" }; }
      if (t.state === "gone") return bad("failed to connect to local tailscaled");
      if (said === "status --json") return fine(JSON.stringify({ Version: "1.106.4", BackendState: t.state, Self: { HostName: "secret-self", DNSName: `${t.host}.`, OS: "windows", Online: true }, CertDomains: t.certs ? [t.host] : null, Peer: { "nodekey:1": { HostName: "secret-other", DNSName: "secret-other.x.ts.net.", OS: "linux", Online: true }, "nodekey:2": { HostName: "secret-phone", DNSName: "secret-phone.x.ts.net.", OS: "android", Online: t.phone } } }));
      if (said === "serve status --json") return fine(JSON.stringify(t.serve));
      const on = /^serve --bg --https=(\d+) http:\/\/127\.0\.0\.1:(\d+)$/.exec(said), off = /^serve --https=(\d+) off$/.exec(said);
      if (on && on[1] === on[2]) { if (t.refuse) return bad(t.refuse); t.ours(+on[1]); return fine("Available within your tailnet:"); }
      if (off) { if (t.refuse) return bad(t.refuse); if (!t.serve.TCP?.[off[1]]) return bad("error: failed to remove web serve: handler does not exist"); delete t.serve.TCP[off[1]]; delete t.serve.Web[`${t.host}:${off[1]}`]; if (!t.ports().length) t.serve = {}; return fine(""); }
      t.odd.push(said); return bad("unknown command");
    } finally { t.going--; }
  };
  return t;
}
