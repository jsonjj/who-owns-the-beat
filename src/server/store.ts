import Database from "better-sqlite3";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import type { Ack, Principal, Room, Session } from "../shared/types";
export const hash = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export class Store {
  readonly db: Database.Database;
  constructor(path: string) {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    }
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("synchronous = FULL");
    this.db.exec(
      `CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY);INSERT OR IGNORE INTO migrations VALUES(1);CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,code TEXT UNIQUE NOT NULL,body TEXT NOT NULL,updated INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS receipts(principal TEXT NOT NULL,id TEXT NOT NULL,room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,payload_hash TEXT NOT NULL,response TEXT NOT NULL,PRIMARY KEY(principal,id));CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,kind TEXT NOT NULL,expires INTEGER NOT NULL);`,
    );
    if (path !== ":memory:") chmodSync(path, 0o600);
  }
  save(room: Room) {
    this.db
      .prepare(
        "INSERT INTO rooms(id,code,body,updated) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,updated=excluded.updated",
      )
      .run(
        room.id,
        room.code,
        JSON.stringify({ schemaVersion: 1, ...room }),
        room.updatedAt,
      );
  }
  get(id: string): Room | undefined {
    const row = this.db.prepare("SELECT body FROM rooms WHERE id=?").get(id) as
      { body: string } | undefined;
    return row ? JSON.parse(row.body) : undefined;
  }
  byCode(code: string) {
    const row = this.db
      .prepare("SELECT id FROM rooms WHERE code=?")
      .get(code.toUpperCase()) as { id: string } | undefined;
    return row ? this.get(row.id) : undefined;
  }
  rooms() {
    return (
      this.db.prepare("SELECT id FROM rooms").all() as { id: string }[]
    ).map((r) => this.get(r.id)!);
  }
  session(principal: Principal, code: string): Session {
    const token = randomBytes(32).toString("base64url");
    this.db
      .prepare("INSERT INTO sessions VALUES(?,?,?)")
      .run(hash(token), principal.roomId, JSON.stringify(principal));
    return {
      token,
      roomId: principal.roomId,
      code,
      kind: principal.kind,
      ...(principal.playerId ? { playerId: principal.playerId } : {}),
    };
  }
  principal(token: unknown): Principal | undefined {
    if (typeof token !== "string" || token.length > 200) return;
    const row = this.db
      .prepare("SELECT body FROM sessions WHERE hash=?")
      .get(hash(token)) as { body: string } | undefined;
    return row ? JSON.parse(row.body) : undefined;
  }
  receipt(p: Principal, id: string) {
    return this.db
      .prepare(
        "SELECT payload_hash,response FROM receipts WHERE principal=? AND id=?",
      )
      .get(p.id, id) as { payload_hash: string; response: string } | undefined;
  }
  record(p: Principal, id: string, payloadHash: string, ack: Ack) {
    this.db
      .prepare("INSERT INTO receipts VALUES(?,?,?,?,?)")
      .run(p.id, id, p.roomId, payloadHash, JSON.stringify(ack));
  }
  invite(roomId: string, kind: "cohost" | "projector") {
    const invite = randomBytes(32).toString("base64url");
    this.db
      .prepare("INSERT INTO invites VALUES(?,?,?,?)")
      .run(hash(invite), roomId, kind, Date.now() + 600000);
    return invite;
  }
  redeem(invite: string): Session {
    return this.db.transaction(() => {
      const row = this.db
        .prepare("SELECT * FROM invites WHERE hash=? AND expires>?")
        .get(hash(invite), Date.now()) as
        { room: string; kind: Principal["kind"] } | undefined;
      if (!row)
        throw new Error(
          "This invitation expired or was already used. Ask the host for a new link.",
        );
      this.db.prepare("DELETE FROM invites WHERE hash=?").run(hash(invite));
      const room = this.get(row.room)!;
      return this.session(
        { id: crypto.randomUUID(), kind: row.kind, roomId: row.room },
        room.code,
      );
    })();
  }
  delete(id: string) {
    this.db.prepare("DELETE FROM rooms WHERE id=?").run(id);
  }
  revoke(roomId: string) {
    this.db
      .prepare(
        "DELETE FROM sessions WHERE room=? AND json_extract(body,'$.kind') IN ('cohost','projector')",
      )
      .run(roomId);
    this.db
      .prepare(
        "DELETE FROM invites WHERE room=? AND kind IN ('cohost','projector')",
      )
      .run(roomId);
  }
  prune(days: number) {
    for (const room of this.rooms()) {
      if (room.closedAt && Date.now() - room.closedAt > days * 86400000)
        this.delete(room.id);
    }
  }
  close() {
    this.db.close();
  }
}
