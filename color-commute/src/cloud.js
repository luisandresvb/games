// Account-backed save for the published Claude artifact.
//
// When the page runs inside the artifact viewer, the save is mirrored to the viewer's own
// private document (data/users/<id>/progress), so progress survives cleared browser data and
// follows the player to other devices. Anywhere else (a plain web page, a signed-out viewer,
// a view-only viewer) every call quietly does nothing and localStorage alone carries the save.

const WAIT = 10000; // the viewer answers well before this, or never
const GAP = 4000; // at most one write every few seconds while the player is busy
const FATAL = ['invalid_argument', 'not_granted', 'revoked', 'capability_disabled', 'capability_removed', 'transform_error', 'quota_exceeded'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw { code: 'timeout' }; })]);
// savedAt changes on every save; comparing without it means unchanged data is never rewritten
const body = (data) => JSON.stringify({ ...data, savedAt: 0 });

export class Cloud {
  constructor() {
    this.ref = null;
    this.ready = false; // true once the account copy has been read and merged
    this.dead = false;
    this.lastBody = '';
    this.queued = null;
    this.timer = null;
    this.writing = false;
    this.urgent = false;
  }

  get active() { return this.ready && !this.dead; }

  // Resolves the account copy ({} when there is none yet), or null when the cloud can't be used.
  async connect() {
    const claude = typeof window !== 'undefined' ? window.claude : null;
    if (!claude || typeof claude.use !== 'function') return null;
    try {
      const [user, db] = await timeout(Promise.all([claude.use('user'), claude.use('db')]), WAIT);
      if (!user || !db) return null;
      const uid = await timeout(user.id(), WAIT);
      if (!uid) return null; // signed out: no private space to save into
      this.ref = db.doc(`data/users/${uid}/progress`);
      let snap;
      try { snap = await timeout(this.ref.get(), WAIT); }
      catch (e) {
        if (e && e.code !== 'unavailable') throw e;
        await sleep(500 + Math.random() * 1000);
        snap = await timeout(this.ref.get(), WAIT);
      }
      const remote = snap.exists ? JSON.parse(JSON.stringify(snap.data())) : {};
      this.lastBody = snap.exists ? body(remote) : '';
      return remote;
    } catch (e) {
      // without a confirmed read we must not write, or a slow network could overwrite better progress
      this.ref = null;
      this.dead = true;
      return null;
    }
  }

  start() { if (this.ref && !this.dead) this.ready = true; }

  // Queue the latest save; writes are coalesced and only sent when something really changed.
  push(data, now = false) {
    if (!this.active) return;
    const b = body(data);
    if (b === this.lastBody) return;
    this.queued = data;
    if (now) { this.urgent = true; clearTimeout(this.timer); this.timer = null; this.flush(); }
    else if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, GAP);
  }

  async flush() {
    if (this.writing || !this.queued || this.dead) return;
    const data = this.queued;
    this.queued = null;
    const b = body(data);
    if (b === this.lastBody) return;
    this.writing = true;
    let retryIn = 0;
    try {
      await this.write(data);
      this.lastBody = b;
    } catch (e) {
      const code = e && e.code;
      if (FATAL.includes(code)) this.dead = true; // e.g. a view-only viewer: local save only
      else {
        if (!this.queued) this.queued = data; // keep it and try again a little later
        retryIn = code === 'resource_exhausted' ? 15000 : 8000;
      }
    } finally {
      this.writing = false;
    }
    if (!this.queued || this.dead) { this.urgent = false; return; }
    // the page is being hidden or closed: send the newest save straight after the one in flight
    if (this.urgent && !retryIn) { clearTimeout(this.timer); this.timer = null; this.flush(); return; }
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, retryIn || GAP);
  }

  async write(data) {
    const doc = JSON.parse(JSON.stringify(data));
    try { await this.ref.set(doc); }
    catch (e) {
      if (e && FATAL.concat('resource_exhausted').includes(e.code)) throw e;
      await sleep(400 + Math.random() * 800); // transient: one quick retry
      await this.ref.set(doc);
    }
  }
}
