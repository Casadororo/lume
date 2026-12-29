// What stays on the disk: the list of devices, sealed by the app, and the log.
import fs from "node:fs";
import path from "node:path";

const LOG_MAX = 2 * 1024 * 1024;

/** Written beside and renamed, so that a crash leaves the old list or the new one, never half of one. */
function replace(file, bytes) {
  const part = `${file}.part`;
  const fd = fs.openSync(part, "w", 0o600);
  try {
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(part, file);
}

/**
 * `mark`: a second file, in another folder. It holds how many times a right or a choice was given or taken, and so does the list (`lost`).
 * A list that knows of fewer is an older one that was put back by accident, perhaps with a removed device in it, and opens nothing.
 * No list at all beside a second file is a list that is gone, and no beginning: `gone`. So the second file is never there before the first list.
 * The list is written first: a crash between the two leaves it ahead, which is fine, and the next opening brings the second file up to it.
 * A second file that is gone, empty or torn shuts nobody out: it is written anew from the list, and `renewed` says so.
 * Whoever can take it away can write it as well.
 *
 * Only what gives a right has to be on the disk before it counts. Everything else counts at once, and `settle` writes it when the disk takes it.
 */
export function openVault({ file, mark, app, seal, unseal, trouble = () => {}, clock = Date.now }) {
  /** What the second file says, null when it says nothing. */
  function marked() {
    if (!mark) return null;
    let sealed;
    try { sealed = fs.readFileSync(mark); } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
    let read;
    try { read = JSON.parse(unseal(sealed)); } catch { return null; } // empty, or torn when the power went
    if (read?.app !== app) throw new Error("the second file is not of this app");
    return Number.isInteger(read.lost) ? read.lost : null;
  }
  function writeMark(lost) {
    fs.mkdirSync(path.dirname(mark), { recursive: true });
    replace(mark, seal(JSON.stringify({ app, lost })));
    known = lost;
  }

  let data, known, problem, older, renewed, unread, gone;
  let late = false, owed = false; // late: the disk has not taken everything yet. owed: and the list there still gives a right that is gone
  let dropped = false; // the choice is to be erased from a list that cannot be read yet
  // known: what the second file says
  const behind = () => !!mark && (known === null || known < data.lost);
  function open() {
    data = { v: 1, app, devices: [], on: null, lost: 0 };
    known = problem = null;
    older = renewed = unread = gone = false;
    try {
      known = marked();
      data.lost = known ?? 0;
      const read = JSON.parse(unseal(fs.readFileSync(file)));
      const sound = read && read.v === 1 && read.app === app && Array.isArray(read.devices);
      if (!sound) throw new Error("this is no list of devices of this app");
      read.lost ??= 0;
      older = known !== null && known > read.lost;
      if (older) throw new Error("this list of devices is older than the last change");
      data = read;
      renewed = !!mark && known === null;
      if (behind()) bringUp(e => queueMicrotask(() => trouble(e)));
    } catch (e) {
      // No file yet is a beginning. A file that cannot be opened is not: it may have been changed by somebody.
      gone = e.code === "ENOENT" && !!mark && fs.existsSync(mark);
      if (e.code !== "ENOENT") problem = String(e.message);
      else if (gone) problem = "the list of devices is gone";
      else known = 0; // nothing to write down before the first list
      unread = problem !== null && !gone && !!e.code; // the disk did not give it: that may pass
    }
  }
  function bringUp(tell) {
    try { writeMark(data.lost); } catch (e) { tell(e); }
  }
  open();
  return {
    get data() { return data; },
    get problem() { return problem; },
    get older() { return older; },
    get renewed() { return renewed; },
    get unread() { return unread; },
    get gone() { return gone; },
    get owed() { return owed || dropped; },
    /** Reads both files again, after they could not be opened. */
    reopen() {
      if (problem) open();
      if (!problem && dropped) this.drop();
    },
    /** Erases the choice: at once, or as soon as the list can be read. */
    drop() {
      dropped = problem !== null;
      if (data.on) this.save(next => { next.on = null; }, { takes: true });
    },
    /** `first`: it gives a right, and counts only when it is on the disk; or it throws. `takes`: somebody loses a right by it, or it is "off". `counts`: a list from before it is an older one. */
    save(change, { first = false, takes = false, counts = first || takes } = {}) {
      if (problem) throw new Error(`the list of devices cannot be opened: ${problem}`);
      const next = structuredClone(data);
      const result = change(next);
      if (counts) next.lost++;
      if (!first) {
        data = next;
        late = true;
        owed ||= takes;
      }
      try {
        replace(file, seal(JSON.stringify(next)));
      } catch (e) {
        if (first) throw e;
        trouble(e);
        return result;
      }
      data = next;
      late = owed = false;
      if (behind()) bringUp(trouble); // the list itself is written
      return result;
    },
    /** Writes what the disk refused before → whether there was something, and it is written. */
    settle() {
      if (problem || !(late || behind())) return false;
      try {
        if (late) replace(file, seal(JSON.stringify(data)));
        late = owed = false;
        if (behind()) writeMark(data.lost);
        return true;
      } catch {
        return false; // tried again
      }
    },
    /**
     * An empty list, which counts on from the highest number that is known here, so that no list of before opens again. That number may
     * be lost with the files: the clock gives one that no list could count up to. The new list takes the place of the old one in one step, and the
     * second file follows, as always: when it throws, both are as they were.
     */
    reset() {
      const counts = [marked, () => JSON.parse(unseal(fs.readFileSync(file))).lost, () => data.lost].map(count => {
        try { return count(); } catch { return 0; } // it cannot be read: it is written anew
      });
      const lost = Math.max(Math.floor(clock()), ...counts.filter(Number.isInteger).map(n => n + 1));
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.broken`);
      const empty = { v: 1, app, devices: [], on: null, lost };
      replace(file, seal(JSON.stringify(empty)));
      data = empty;
      problem = null;
      older = renewed = unread = gone = late = owed = dropped = false;
      if (behind()) bringUp(trouble);
    },
  };
}

export function openLog({ file, now }) {
  const strangers = new Map(); // what and result -> { since, times }

  function append(entry) {
    try {
      const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
      if (size > LOG_MAX) {
        const all = fs.readFileSync(file);
        const from = all.indexOf(10, all.length - LOG_MAX / 2) + 1;
        replace(file, all.subarray(from));
      }
      fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    } catch { /* a full disk must not stop the app, and never opens anything */ }
  }

  return {
    add(device, what, result = "ok") {
      append({ at: new Date(now()).toISOString(), device, what, result });
    },
    /** From someone unknown: one line a minute for each kind, or a stranger could push the rest out of the log. */
    stranger(what, result) {
      const kind = `${what} ${result}`, known = strangers.get(kind);
      if (known && now() - known.since < 60_000) {
        known.times++;
        return;
      }
      const more = known?.times ? { before: known.times } : {};
      strangers.set(kind, { since: now(), times: 0 });
      append({ at: new Date(now()).toISOString(), device: null, what, result, ...more });
    },
    last(n = 100) {
      let text = "";
      try { text = fs.readFileSync(file, "utf8"); } catch { return []; }
      const lines = text.split("\n").filter(Boolean).slice(-Math.max(1, n));
      return lines.flatMap(line => {
        try { return [JSON.parse(line)]; } catch { return []; }
      });
    },
  };
}
