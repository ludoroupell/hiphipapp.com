// Hip Hip! website: reads a share link on the add/ page (board 32d).
//
// The link is https://hiphipapp.com/add/#<format><base64url>, made by the app's ShareLinks
// package (app/Packages/ShareLinks). Format 1 (1.0 and 1.1) is raw DEFLATE of JSON. Formats 2 and
// 3 (from 1.2, 17 December 2026) are the dates packed as bytes, as CompactLink.swift writes them,
// as they are (2) or squeezed with raw DEFLATE (3): about 60% shorter. Change both together, and
// run design/website-directions/tools/check_add_link.js. Everything after the # stays in this browser:
// it is never sent to the website, and nothing here sends or stores it. Names from the link are
// only ever set as text, never as markup.
//
// It follows ShareLinkCodec's rules: the format digit 1, names up to 80 characters, at most 300
// dates, a child without a year shown as a grown-up, a bump needing a year, and a link working
// for a month from the day it was sent, that last day included.

(() => {
  "use strict";

  // The App Store listing (Links.appStoreID in the app), live since 17 December 2026. Left empty,
  // the button would say Coming soon to iPhone instead.
  const APP_STORE_URL = "https://apps.apple.com/app/id6844780619";

  const LONGEST_NAME = 80;
  const MOST_DATES = 300;
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const COLOURS = ["var(--tomato)", "var(--cobalt)", "var(--sunshine)", "var(--mint)", "var(--bubblegum)"];

  const $ = (id) => document.getElementById(id);

  function show(state) {
    for (const section of document.querySelectorAll(".state")) {
      section.hidden = section.dataset.state !== state;
    }
    fitTop();
  }

  /** Ends the sunshine block 36px under the heading that's showing, however long it runs. */
  function fitTop() {
    const sub = document.querySelector(".state:not([hidden]) .sub");
    if (!sub) return;
    const bottom = sub.getBoundingClientRect().bottom + scrollY;
    document.body.style.setProperty("--top", `${Math.ceil(bottom + 36)}px`);
  }
  addEventListener("resize", fitTop);
  document.fonts?.ready.then(fitTop);

  // MARK: Reading the link

  class LinkError extends Error {}

  function bytes(base64url) {
    if (!/^[A-Za-z0-9_-]+$/.test(base64url)) throw new LinkError("damaged");
    let base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4) base64 += "=";
    let binary;
    try { binary = atob(base64); } catch { throw new LinkError("damaged"); }
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }

  async function inflate(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text();
  }

  async function inflateBytes(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function clean(text) {
    if (typeof text !== "string") return null;
    // Control characters out, spaces trimmed, as the app does.
    const kept = text.replace(/[\u0000-\u001F\u007F-\u009F]/g, "").trim();
    return kept ? Array.from(kept).slice(0, LONGEST_NAME).join("") : null;
  }

  function monthLength(month, year) {
    if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
    return [4, 6, 9, 11].includes(month) ? 30 : 31;
  }

  /** "2021-12-21" or "12-21" (no year), as { year, month, day }, or null. */
  function day(text) {
    if (typeof text !== "string" || !/^\d+(-\d+){1,2}$/.test(text)) return null;
    const parts = text.split("-").map(Number);
    const [year, month, date] = parts.length === 3 ? parts : [null, ...parts];
    if (month < 1 || month > 12 || date < 1 || date > monthLength(month, year ?? 2000)) return null;
    if (year !== null && (year < 1900 || year > 2200)) return null;
    return { year, month, day: date };
  }

  function read(json) {
    const sent = day(json && json.s);
    if (!sent || sent.year === null) throw new LinkError("damaged");
    const people = (Array.isArray(json.p) ? json.p : []).flatMap((entry) => {
      const name = clean(entry && entry.n);
      const born = day(entry && entry.b);
      if (!name || !clean(entry.i) || !born) return [];
      return [{ id: clean(entry.i), name, born, isKid: entry.k === true && born.year !== null }];
    }).slice(0, MOST_DATES);
    const bumps = (Array.isArray(json.u) ? json.u : []).flatMap((entry) => {
      const name = clean(entry && entry.n);
      const due = day(entry && entry.d);
      if (!name || !clean(entry.i) || !due || due.year === null) return [];
      return [{ id: clean(entry.i), name, due }];
    }).slice(0, Math.max(0, MOST_DATES - people.length));
    if (!people.length && !bumps.length) throw new LinkError("damaged");
    return { from: clean(json.f) ?? "", sent, people, bumps };
  }

  // Formats 2 and 3: see CompactLink.swift for the layout. Dates are numbers,
  // (year − 1900) × 372 + (month − 1) × 31 + (day − 1), or without the year just the last part.
  function packed(data) {
    let at = 0;
    const byte = () => {
      if (at >= data.length) throw new LinkError("damaged");
      return data[at++];
    };
    const take = (count) => {
      if (at + count > data.length) throw new LinkError("damaged");
      at += count;
      return data.subarray(at - count, at);
    };
    const varint = () => {
      let value = 0;
      for (let shift = 0; shift <= 21; shift += 7) {
        const next = byte();
        value += (next & 0x7f) * 2 ** shift;
        if (!(next & 0x80)) return value;
      }
      throw new LinkError("damaged");
    };
    const text = () => {
      const length = varint();
      if (length > 4000) throw new LinkError("damaged");
      try { return new TextDecoder("utf-8", { fatal: true }).decode(take(length)); } catch (error) {
        throw error instanceof LinkError ? error : new LinkError("damaged");
      }
    };
    const date = (index, hasYear) => {
      if (!hasYear && index >= 372) return null;
      const monthDay = index % 372;
      const month = Math.floor(monthDay / 31) + 1;
      const dayOfMonth = (monthDay % 31) + 1;
      return day(hasYear ? `${Math.floor(index / 372) + 1900}-${month}-${dayOfMonth}` : `${month}-${dayOfMonth}`);
    };
    const id = (idBytes, isBaby) => (isBaby ? "baby-" : "") + "link-"
      + btoa(String.fromCharCode(...idBytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

    const from = text();
    const sent = date(varint(), true);
    if (!sent) throw new LinkError("damaged");
    const peopleCount = varint();
    if (peopleCount > MOST_DATES * 4) throw new LinkError("damaged");
    const people = [];
    for (let n = 0; n < peopleCount; n++) {
      const flags = byte();
      if (flags & 64 && byte() === 0) text(); // The circle: the page doesn't show it.
      const idBytes = take(6);
      const born = date(varint(), (flags & 2) !== 0);
      const name = clean(text());
      if (flags & 16) text(); // Who wishes go to.
      if (born && name) people.push({ id: id(idBytes, (flags & 32) !== 0), name, born, isKid: (flags & 1) !== 0 && born.year !== null });
    }
    const bumpCount = varint();
    if (bumpCount > MOST_DATES * 4) throw new LinkError("damaged");
    const bumps = [];
    for (let n = 0; n < bumpCount; n++) {
      byte(); // Flags: due month only.
      const idBytes = take(6);
      const due = date(varint(), true);
      const name = clean(text());
      if (due && name) bumps.push({ id: id(idBytes, false), name, due });
    }
    if (!people.length && !bumps.length) throw new LinkError("damaged");
    const kept = people.slice(0, MOST_DATES);
    return { from: clean(from) ?? "", sent, people: kept, bumps: bumps.slice(0, Math.max(0, MOST_DATES - kept.length)) };
  }

  async function decode(fragment) {
    const text = fragment.trim();
    if (!text) throw new LinkError("empty");
    const format = text[0];
    if (!["1", "2", "3"].includes(format)) throw new LinkError(/\d/.test(format) ? "newer" : "damaged");
    try {
      const data = bytes(text.slice(1));
      if (format === "1") return read(JSON.parse(await inflate(data)));
      return packed(format === "3" ? await inflateBytes(data) : data);
    } catch (error) {
      throw error instanceof LinkError ? error : new LinkError("damaged");
    }
  }

  // MARK: Days

  const asDate = (d, year) => new Date(year, d.month - 1, Math.min(d.day, monthLength(d.month, year)));
  const short = (date) => `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  const dayMonth = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  const today = (() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); })();

  /** The same day a month on, or that month's last day when it's shorter. */
  function lastDay(sent) {
    const month = sent.month === 12 ? 1 : sent.month + 1;
    const year = sent.month === 12 ? sent.year + 1 : sent.year;
    return new Date(year, month - 1, Math.min(sent.day, monthLength(month, year)));
  }

  /** "Turns 5 on Mon 21 Dec", "1st birthday on …", "Born 2 Dec", "Birthday on Wed 17 Mar". */
  function line(person) {
    const { born } = person;
    if (born.year !== null) {
      const bornDate = asDate(born, born.year);
      const days = Math.round((today - bornDate) / 86400000);
      if (days >= 0 && days < 60) return `Born ${dayMonth(bornDate)}`;
    }
    let next = asDate(born, today.getFullYear());
    if (next < today) next = asDate(born, today.getFullYear() + 1);
    if (born.year === null || next.getFullYear() <= born.year) return `Birthday on ${short(next)}`;
    const turning = next.getFullYear() - born.year;
    return `${turning === 1 ? "1st birthday" : `Turns ${turning}`} on ${short(next)}`;
  }

  /** The colour the app will give them, from their id, as AppStore.tint(for:) does. */
  function tint(id) {
    let value = 0;
    for (const ch of id) value = (value * 31 + ch.codePointAt(0)) % 9973;
    return value % COLOURS.length;
  }

  // MARK: Showing it

  const possessive = (name) => `${name}’s`;

  function title(dates) {
    const who = dates.from ? `${possessive(dates.from)} shared` : "You’ve been sent";
    const count = dates.people.length + dates.bumps.length;
    if (count === 1 && dates.people.length === 1) return `${who} ${possessive(dates.people[0].name.split(" ")[0])} birthday${dates.from ? " with you" : ""}`;
    if (count === 1) return `${who} ${possessive(dates.bumps[0].name)} due date${dates.from ? " with you" : ""}`;
    return `${who} ${count} dates${dates.from ? " with you" : ""}`;
  }

  function row(tile, name, detail) {
    const li = document.createElement("li");
    const who = document.createElement("span");
    who.className = "who";
    const b = document.createElement("b");
    b.textContent = name;
    const span = document.createElement("span");
    span.textContent = detail;
    who.append(b, span);
    li.append(tile, who);
    return li;
  }

  function dateTile(person) {
    const tile = document.createElement("span");
    const colour = tint(person.id);
    tile.className = colour === 1 ? "tile on-cobalt" : "tile";
    tile.style.background = COLOURS[colour];
    tile.setAttribute("aria-hidden", "true");
    const next = asDate(person.born, today.getFullYear());
    const d = document.createElement("span");
    d.className = "d";
    d.textContent = String(next.getDate());
    const m = document.createElement("span");
    m.className = "m";
    m.textContent = MONTHS[next.getMonth()].toUpperCase();
    tile.append(d, m);
    return tile;
  }

  function bumpTile() {
    const tile = document.createElement("span");
    tile.className = "tile bump";
    tile.setAttribute("aria-hidden", "true");
    tile.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1.6 2 2.4 3.4 2.4 4.6A2.4 2.4 0 0 1 12 10a2.4 2.4 0 0 1-2.4-2.4C9.6 6.4 10.4 5 12 3Z"/><rect x="8.5" y="12" width="7" height="9" rx="2"/></svg>';
    return tile;
  }

  /** Shows the first 50 and says how many more, so a long link stays a short page. */
  function list(dates) {
    const ul = $("dates-list");
    const rows = [
      ...dates.people.map((p) => row(dateTile(p), p.name, line(p))),
      ...dates.bumps.map((b) => row(bumpTile(), b.name, `Due ${short(asDate(b.due, b.due.year))}`)),
    ];
    ul.append(...rows.slice(0, 50));
    if (rows.length > 50) {
      $("dates-more").hidden = false;
      $("dates-more").textContent = `And ${rows.length - 50} more, all added together in Hip Hip!`;
    }
  }

  function offerTheApp(fragment, until) {
    $("get").hidden = false;
    $("open-app").href = `hiphip://add#${fragment}`;
    const button = $("get-button");
    if (APP_STORE_URL) button.href = APP_STORE_URL;
    else {
      button.textContent = "Coming soon to iPhone";
      $("get-note").textContent = "Hip Hip! isn’t in the App Store yet.";
    }
    if (until) $("get-note").textContent += ` This link works until ${short(until)}.`;
    // The app can't see this page, so the link goes with them on the clipboard: on first open,
    // Hip Hip! offers a Paste button, and only reads the clipboard when it's tapped.
    button.addEventListener("click", async (event) => {
      if (!APP_STORE_URL || !navigator.clipboard) return;
      event.preventDefault();
      try {
        await navigator.clipboard.writeText(location.href);
        $("get-note").textContent = "Link copied. When Hip Hip! is installed, open it and tap Paste.";
      } catch { /* Copying isn't allowed here: they can still tap the link again later. */ }
      location.href = APP_STORE_URL;
    });
  }

  async function start() {
    const fragment = location.hash.replace(/^#/, "");
    if (!fragment) return show("empty");
    // Format 2 needs nothing from the browser; 1 and 3 need it to unsqueeze them.
    if (fragment[0] !== "2" && !("DecompressionStream" in window)) {
      // An older browser: the app can still read it.
      show("unread");
      offerTheApp(fragment, null);
      return;
    }
    try {
      const dates = await decode(fragment);
      const until = lastDay(dates.sent);
      if (today > until) {
        show("expired");
        const from = dates.from || "Whoever sent it";
        $("expired-text").textContent = `${from} sent it on ${short(asDate(dates.sent, dates.sent.year))}, and links from Hip Hip! work for a month.`;
        $("expired-ask").textContent = dates.from ? `Ask ${dates.from} for a new one` : "Ask for a new one";
        return;
      }
      $("dates-title").textContent = title(dates);
      list(dates);
      show("dates");
      offerTheApp(fragment, until);
      $("trust").hidden = false;
    } catch (error) {
      show(error instanceof LinkError && error.message === "newer" ? "newer"
        : error instanceof LinkError && error.message === "empty" ? "empty" : "damaged");
    }
  }

  start();
  // A second link opened in the same tab only changes the hash.
  addEventListener("hashchange", () => location.reload());
})();
