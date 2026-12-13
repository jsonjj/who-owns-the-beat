import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { Server } from "socket.io";
import { z } from "zod";
import { Store, hash } from "./store";
import { addPlayer, mutateRoom, newRoom } from "./engine";
import { roomView } from "./views";
import { commandSchema, joinSchema, settingsSchema } from "./validation";
import type { Ack, Principal } from "../shared/types";
export interface ServerOptions {
  dbPath: string;
  setupSecret: string;
  allowedOrigins?: string[];
  publicJoinUrl?: string;
  dev?: boolean;
  retentionDays?: number;
}
class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  take(key: string, limit: number, perMs: number) {
    const now = Date.now();
    const previous = this.buckets.get(key) || { tokens: limit, at: now };
    const tokens =
      Math.min(limit, previous.tokens + ((now - previous.at) * limit) / perMs) -
      1;
    this.buckets.set(key, { tokens, at: now });
    if (this.buckets.size > 20000) {
      for (const [k, v] of this.buckets)
        if (now - v.at > perMs * 2) this.buckets.delete(k);
    }
    return tokens >= 0;
  }
}
export async function createGameServer(options: ServerOptions) {
  const store = new Store(options.dbPath);
  store.prune(options.retentionDays ?? 7);
  const app = express();
  const http = createServer(app);
  const limiter = new RateLimiter();
  const allowed = new Set(options.allowedOrigins || []);
  if (options.publicJoinUrl) allowed.add(new URL(options.publicJoinUrl).origin);
  const validOrigin = (origin: unknown, host?: string) =>
    typeof origin === "string" &&
    (allowed.has(origin) ||
      origin === `http://${host}` ||
      origin === `https://${host}`);
  const io = new Server(http, {
    maxHttpBufferSize: 32768,
    connectTimeout: 15000,
    pingInterval: 20000,
    pingTimeout: 20000,
    cors: {
      origin: (o, cb) => cb(null, !o || validOrigin(o)),
      methods: ["GET", "POST"],
      credentials: false,
    },
    allowRequest: (req, cb) =>
      cb(
        null,
        !req.headers.origin ||
          validOrigin(req.headers.origin, req.headers.host),
      ),
    serveClient: false,
  });
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: options.dev
        ? false
        : {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              fontSrc: ["'self'"],
              imgSrc: ["'self'", "data:", "blob:"],
              connectSrc: ["'self'", ...Array.from(allowed)],
              mediaSrc: ["'self'", "blob:"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              upgradeInsecureRequests: null,
            },
          },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!validOrigin(origin, req.headers.host)) {
        res.status(403).json({
          error: "This frontend origin is not allowed by the backend.",
        });
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Authorization,Content-Type",
      );
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    if (req.path.startsWith("/api/"))
      res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "32kb", strict: true }));
  const token = (req: express.Request) =>
    req.headers.authorization?.replace(/^Bearer /, "") || "";
  const auth = (req: express.Request) => {
    const p = store.principal(token(req));
    if (!p)
      throw Object.assign(
        new Error("Your session expired. Rejoin or recover with the host."),
        { status: 401 },
      );
    return p;
  };
  const isOwner = (value: string) => {
    const a = Buffer.from(hash(value)),
      b = Buffer.from(hash(options.setupSecret));
    return timingSafeEqual(a, b);
  };
  const baseFor = (req?: express.Request) =>
    options.publicJoinUrl ||
    (req ? `${req.protocol}://${req.get("host")}/` : "http://localhost:3000/");
  const viewsBase = new Map<string, string>();
  const viewFor = (
    room: import("../shared/types").Room,
    principal: Principal,
  ) => ({
    ...roomView(room, principal, viewsBase.get(room.id) || baseFor()),
    ...(["host", "cohost"].includes(principal.kind)
      ? {
          audioDevices: Array.from(io.sockets.sockets.values())
            .filter(
              (s) => s.data.principal?.roomId === room.id && s.data.audioDevice,
            )
            .map(
              (s) =>
                s.data.audioDevice as {
                  id: string;
                  label: string;
                  kind: "host" | "cohost" | "projector";
                },
            ),
        }
      : {}),
  });
  const updatePresence = (roomId: string) => {
    const room = store.get(roomId);
    if (!room) return;
    const connected = new Set(
      Array.from(io.sockets.sockets.values()).map(
        (s) => (s.data.principal as Principal | undefined)?.playerId,
      ),
    );
    let changed = false;
    for (const p of room.players) {
      const c = connected.has(p.id);
      if (p.connected !== c) {
        p.connected = c;
        changed = true;
      }
    }
    if (changed) {
      room.revision++;
      room.updatedAt = Date.now();
      store.save(room);
    }
  };
  const sendState = (
    socket: import("socket.io").Socket,
    room: import("../shared/types").Room,
  ) => {
    if (socket.data.lastRevision === room.revision) return;
    const principal = socket.data.principal as Principal;
    socket.emit("room:state", viewFor(room, principal));
    socket.data.lastRevision = room.revision;
  };
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const broadcast = (roomId: string) => {
    const timer = pending.get(roomId);
    if (timer) {
      clearTimeout(timer);
      pending.delete(roomId);
    }
    const room = store.get(roomId);
    if (!room) return;
    for (const socket of io.sockets.sockets.values()) {
      const p = socket.data.principal as Principal;
      if (p.roomId === roomId) sendState(socket, room);
    }
  };
  const schedule = (roomId: string) => {
    if (!pending.has(roomId))
      pending.set(
        roomId,
        setTimeout(() => {
          pending.delete(roomId);
          broadcast(roomId);
        }, 24),
      );
  };
  const route =
    (
      fn: (req: express.Request, res: express.Response) => unknown,
    ): express.RequestHandler =>
    (req, res, next) => {
      try {
        Promise.resolve(fn(req, res)).catch(next);
      } catch (e) {
        next(e);
      }
    };
  app.get("/api/config", (_req, res) =>
    res.json({ version: 1, requiresHostSecret: true }),
  );
  app.get("/api/health", (_req, res) => res.json({ ok: true, version: 1 }));
  app.post(
    "/api/rooms",
    route((req, res) => {
      if (!limiter.take(`create:${req.ip}`, 10, 60000))
        throw Object.assign(
          new Error("Too many room creation attempts. Try again shortly."),
          { status: 429 },
        );
      if (!isOwner(token(req)))
        throw Object.assign(
          new Error("Enter the host setup key printed by your local server."),
          { status: 401 },
        );
      const settings = settingsSchema.parse(req.body);
      const room = newRoom(settings);
      room.joinBaseUrl = baseFor(req);
      while (store.byCode(room.code)) room.code = newRoom().code;
      const session = store.db.transaction(() => {
        store.save(room);
        return store.session(
          { id: crypto.randomUUID(), kind: "host", roomId: room.id },
          room.code,
        );
      })();
      viewsBase.set(room.id, baseFor(req));
      res.status(201).json(session);
    }),
  );
  app.post(
    "/api/join",
    route((req, res) => {
      if (!limiter.take(`join:${req.ip}`, 180, 60000))
        throw Object.assign(
          new Error("Too many join attempts. Try again shortly."),
          { status: 429 },
        );
      const input = joinSchema.parse(req.body);
      const room = store.byCode(input.code);
      if (!room)
        throw Object.assign(
          new Error("Room not found. Check the six-character code."),
          { status: 404 },
        );
      const session = store.db.transaction(() => {
        const player = addPlayer(
          room,
          input.alias,
          input.preferences,
          input.spectator,
        );
        room.revision++;
        room.updatedAt = Date.now();
        store.save(room);
        return store.session(
          {
            id: crypto.randomUUID(),
            kind: player.spectator ? "spectator" : "player",
            roomId: room.id,
            playerId: player.id,
          },
          room.code,
        );
      })();
      if (!viewsBase.has(room.id))
        viewsBase.set(
          room.id,
          options.publicJoinUrl || room.joinBaseUrl || baseFor(req),
        );
      broadcast(room.id);
      res.status(201).json(session);
    }),
  );
  app.post(
    "/api/resume",
    route((req, res) => {
      const supplied = z.string().max(200).parse(req.body.token);
      const p = store.principal(supplied);
      if (!p)
        throw Object.assign(
          new Error(
            "Recovery token is not valid. Ask the host to replace your session.",
          ),
          { status: 401 },
        );
      const room = store.get(p.roomId);
      if (!room)
        throw Object.assign(new Error("This local session has been deleted."), {
          status: 404,
        });
      res.json({
        token: supplied,
        roomId: p.roomId,
        code: room.code,
        kind: p.kind,
        playerId: p.playerId,
      });
    }),
  );
  app.post(
    "/api/invites/redeem",
    route((req, res) => {
      if (!limiter.take(`invite:${req.ip}`, 30, 60000))
        throw Object.assign(new Error("Too many invitation attempts."), {
          status: 429,
        });
      res.json(
        store.redeem(z.string().min(20).max(100).parse(req.body.invite)),
      );
    }),
  );
  app.post(
    "/api/recover",
    route((req, res) => {
      const p = auth(req);
      if (p.kind !== "host")
        throw Object.assign(
          new Error("Only the primary host recovers a player session."),
          { status: 403 },
        );
      const room = store.get(p.roomId)!;
      const player = room.players.find((x) => x.id === req.body.playerId);
      if (!player) throw new Error("Participant not found.");
      const reason = z.string().trim().min(1).max(120).parse(req.body.reason);
      store.db.transaction(() => {
        store.db
          .prepare(
            "DELETE FROM sessions WHERE room=? AND json_extract(body,'$.playerId')=?",
          )
          .run(room.id, player.id);
        room.audit.push({
          at: Date.now(),
          actor: p.id,
          action: `Recovered ${player.alias} on another device`,
          reason,
        });
        store.save(room);
      })();
      for (const s of io.sockets.sockets.values())
        if (s.data.principal?.playerId === player.id) {
          s.emit("session:revoked", {
            reason:
              "The host recovered your participant identity on another device.",
          });
          s.disconnect(true);
        }
      res.json(
        store.session(
          {
            id: crypto.randomUUID(),
            kind: player.spectator ? "spectator" : "player",
            roomId: room.id,
            playerId: player.id,
          },
          room.code,
        ),
      );
      broadcast(room.id);
    }),
  );
  app.get(
    "/api/rooms/:id/export",
    route((req, res) => {
      const p = auth(req);
      if (p.roomId !== req.params.id || !["host", "cohost"].includes(p.kind))
        throw Object.assign(new Error("Only the room host can export."), {
          status: 403,
        });
      const room = store.get(p.roomId)!;
      const exported = structuredClone(room);
      const aliases = req.query.aliases === "true";
      if (!aliases) {
        for (const player of exported.players)
          player.alias = `Participant ${exported.players.indexOf(player) + 1}`;
        for (const s of exported.studios) {
          s.feedback = [];
          if (s.redesign) {
            s.redesign.draft.rationale = "";
            if (s.redesign.final) s.redesign.final.rationale = "";
            for (const suggestion of Object.values(s.redesign.suggestions))
              suggestion.rationale = "";
          }
        }
        exported.audit = [];
      }
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="who-owns-the-beat-${room.code}.json"`,
      );
      res.json({
        schemaVersion: 1,
        exportedAt: Date.now(),
        fictional: true,
        consentReminder:
          "Keep this export local. Obtain participant consent before sharing music or aliases.",
        room: exported,
      });
    }),
  );
  io.use((socket, next) => {
    const p = store.principal(socket.handshake.auth?.token);
    if (!p || !store.get(p.roomId)) {
      next(new Error("Your session is unavailable. Rejoin with the host."));
      return;
    }
    if (!limiter.take(`connection:${p.id}`, 30, 60000)) {
      next(new Error("Reconnect limit reached. Wait a moment."));
      return;
    }
    socket.data.principal = p;
    next();
  });
  io.on("connection", (socket) => {
    const p = socket.data.principal as Principal;
    const room = store.get(p.roomId)!;
    const incomingBase =
      options.publicJoinUrl ||
      room.joinBaseUrl ||
      socket.handshake.headers.origin ||
      `http://${socket.handshake.headers.host}`;
    if (!viewsBase.has(room.id)) viewsBase.set(room.id, incomingBase);
    updatePresence(room.id);
    broadcast(room.id);
    socket.on("room:sync", () => {
      const r = store.get(p.roomId);
      if (r) socket.emit("room:state", viewFor(r, p));
    });
    socket.on("room:command", (raw: unknown, reply: unknown) => {
      const respond =
        typeof reply === "function" ? (reply as (a: Ack) => void) : () => {};
      try {
        if (!store.principal(socket.handshake.auth.token))
          throw new Error("This session has been revoked.");
        if (!limiter.take(`event:${p.id}`, 60, 1000))
          throw new Error(
            "Too many updates. Your saved work is safe; slow down briefly.",
          );
        const command = commandSchema.parse(raw);
        if (command.type === "audio.register") {
          if (!["host", "cohost", "projector"].includes(p.kind))
            throw new Error(
              "Only a host or projector can register classroom audio.",
            );
          const device = z
            .object({
              outputId: z.string().min(1).max(80),
              label: z.string().trim().min(1).max(60),
            })
            .parse(command.payload);
          socket.data.audioDevice = {
            id: device.outputId,
            label: device.label,
            kind: p.kind,
          };
          for (const peer of io.sockets.sockets.values())
            if (peer.data.principal?.roomId === p.roomId)
              peer.data.lastRevision = undefined;
          broadcast(p.roomId);
          respond({ ok: true });
          return;
        }
        const payloadHash = hash(JSON.stringify(command));
        const old = store.receipt(p, command.id);
        if (old) {
          if (old.payload_hash !== payloadHash)
            throw new Error("Command ID was reused with different content.");
          respond(JSON.parse(old.response));
          return;
        }
        let ack: Ack;
        let deleted = false;
        store.db.transaction(() => {
          const current = store.get(p.roomId);
          if (!current) throw new Error("This room has been deleted.");
          ack = mutateRoom(current, p, command);
          if (command.type === "invite.create") {
            ack.data = {
              invite: store.invite(
                current.id,
                z.enum(["cohost", "projector"]).parse(command.payload.kind),
              ),
            };
          }
          if (command.type === "invite.revoke") store.revoke(current.id);
          if (command.type === "room.delete") {
            store.delete(current.id);
            deleted = true;
          } else {
            store.save(current);
            store.record(p, command.id, payloadHash, ack);
          }
        })();
        if (deleted) {
          // Deliver the committed result before closing the initiating socket.
          respond(ack!);
          for (const s of io.sockets.sockets.values())
            if (s.data.principal?.roomId === p.roomId) {
              s.emit("room:deleted");
              s.disconnect(true);
            }
          return;
        } else {
          if (command.type === "invite.revoke") {
            for (const peer of io.sockets.sockets.values())
              if (
                peer.data.principal?.roomId === p.roomId &&
                ["cohost", "projector"].includes(peer.data.principal?.kind)
              ) {
                peer.emit("session:revoked", {
                  reason:
                    "The primary host revoked this co-host/projector access.",
                });
                peer.disconnect(true);
              }
          }
          const saved = store.get(p.roomId)!;
          sendState(socket, saved);
          if (
            command.type.startsWith("phase.") ||
            command.type.startsWith("playback.") ||
            command.type === "room.end" ||
            command.type === "redesign.reopen"
          )
            broadcast(p.roomId);
          else schedule(p.roomId);
        }
        respond(ack!);
      } catch (e) {
        const err =
          e instanceof z.ZodError
            ? e.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; ")
            : e instanceof Error
              ? e.message
              : "The command could not be saved.";
        respond({ ok: false, error: err, code: "REJECTED" });
        const r = store.get(p.roomId);
        if (r) socket.emit("room:state", viewFor(r, p));
      }
    });
    socket.on("disconnect", () => {
      updatePresence(p.roomId);
      for (const peer of io.sockets.sockets.values())
        if (peer.data.principal?.roomId === p.roomId)
          peer.data.lastRevision = undefined;
      broadcast(p.roomId);
    });
  });
  if (options.dev) {
    const { createServer: createVite } = await import("vite");
    const vite = await createVite({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    http.once("close", () => void vite.close());
  } else app.use(express.static(resolve("dist"), { index: "index.html" }));
  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const e = error as { status?: number; message?: string };
      const message =
        error instanceof z.ZodError
          ? error.issues.map((i) => i.message).join("; ")
          : e.message || "Request failed.";
      res.status(e.status || 400).json({ error: message });
    },
  );
  let closing = false;
  return {
    app,
    http,
    io,
    store,
    close: async () => {
      if (closing) return;
      closing = true;
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (http.listening)
        await new Promise<void>((resolve) => http.close(() => resolve()));
      store.close();
    },
  };
}
