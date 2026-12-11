# Architecture and rules

The authoritative implementation is `src/server/engine.ts`; all live changes arrive at `src/server/app.ts` and are checked against `src/server/validation.ts`. Pure rules in `src/shared/domain.ts`, exact arithmetic in `math.ts`, and team formation in `teams.ts` are shared with explicit browser-only practice. React views are projections, never the source of authority. See the approved plan for the diagram and detailed screen inventory.

## Transaction and protocol

Socket handshake `{auth:{token}}`; server emits `room:state` (versioned `RoomView`). Client emits `room:command` with `{id,type,phaseEpoch,entityRevision?,payload}` and waits for `{ok,error?,code?,revision?,data?}`. UUID command IDs are unique per principal. Same ID+same serialized payload returns the committed receipt; different payload rejects. Track, arrangement and proposal entities have individual revisions; phaseEpoch prevents stale-phase commands. Server reads actor/room membership/role from hashed authenticated credentials, never trusts IDs or money supplied by a client. Store transaction commits authoritative room+receipt before publishing filtered snapshots. A lost broadcast is repaired by the next complete snapshot or reconnect. No promise of delivery based only on Socket.IO's default behavior.

SQLite schema migration1 uses `rooms` JSON with schemaVersion1, `sessions`, `receipts`, `invites` and relational deletion cascades. Keeping a small room as one versioned document makes phase checkpoint/receipt transactions atomic; concurrent edits to different tracks still use separate revisions. One process is the intended deployment. JSON snapshots are not a horizontally distributed database or a multi-node Socket.IO adapter.

## Authorization and visibility

| Actor | Allowed |
|---|---|
| Primary host | Room settings, roster, role assignment, phase/timer, audit/fallback, judging, audio output, invite/revoke, recovery, local export, end/delete |
| Co-host | Same workshop operations except invite/revoke/recovery/delete |
| Player | Own assigned track private drafts/apply in allowed phases; feedback/readiness; own ballot; proposal suggestion/approval |
| Remixer | Non-destructive candidates and final selection during Remix; source notes locked |
| Publisher | Branding and sole release submission; cannot edit another person's source tracks |
| Redesign facilitator | Shared proposal save/submit; every member still suggests and approves |
| Spectator/projector | Read-only, stage-filtered views; no mutations/ballots |

Hosts inspect private data; projector is a separate credential and never inherits admin privileges. Origin drafts go only to their owner and host. Own-team published tracks are available in production, other studios' music only at listening. Before reveal, release data excludes registered owner, credit selections and acknowledgment. Exact private publisher rule is delivered only to that publisher during release briefing/activity. Charts include studio revenue, not personal allocation. Individual ballots and proposal approvals never reach public display. Host invites expire after ten minutes and one redemption. Player setup requires alias+room code, not an account.

## Phase and timer semantics

`lobby → orientation → origin_briefing → origin → production_briefing → production → remix_briefing → remix → release_briefing → release → listening → voting_briefing → voting → vote_closed → charts → ownership → history → redesign_briefing → redesign → proposals → aggregate → comparison → closing → ended`.

Only authorized explicit Next changes stage. Readiness/acknowledgment is informational. Countdowns are server deadlines; clients calculate offset using serverNow. Zero shows overtime and does not lock inputs/submit/advance. Pause saves remaining time (including negative overtime) and freezes mutations for active work; local audition remains possible. Next from incomplete source phases requires explicit confirmation: use the actual saved valid private draft, otherwise label an original starter as system fallback. Immutable source/mix/release/proposal checkpoints cannot be overwritten. Safe return from proposals to redesign is allowed only before aggregate finalization and clears approvals/submission.

## Teams and responsibility mapping

Size4: melody | drums | bass+harmony+remix | publishing. Size5: melody | drums | bass+harmony | remix | publishing. Size6: six separate people. Same instruments/track counts/release length for every size. Seeded assignment is reproducible; preferences search all at most720 assignments; manual roles require the exact combinations. Publisher is separate from musical roles in live play; solo practice is explicitly different.

Team balancing enumerates feasible target-size distributions, uses exhaustive partition search up to twelve players, then deterministic feasible capacity assignments with improving pairwise swaps. Objective prioritizes preserved same-team pairs, then player moves, team churn and imbalance, with stable tie ordering. Above12 it is a heuristic and does not claim global optimality. Host sees preview/moves/reasons and controls accept/cancel/undo. Atomic joining prevents a race for the last slot exceeding6. Seven is invalid, fewer than4 is practice, one valid studio is unranked, two use host/co-host judging or unranked. Late arrivals spectate; replacements require audit.

## Vote and prize math

Each ballot ranks two distinct outside studios:2 and1 points. Per candidate j, each other source studio i with valid votes supplies its points divided by valid ballots; the score averages those source-studio means. Empty source studios are excluded and named. At least two independent source studios are needed for participant ranking; otherwise extend or choose authorized judging/unranked. Fractions use reduced BigInt numerator/denominator, serialized as strings and compared without display rounding. Judging averages authorized judge ballots equally.

Default rank slots150000/100000/50000 cents. Three studios pay first two; four-plus first three; two judged first one; unranked none. A tied block pools every occupied slot, including zero below cutoff, and splits integer cents deterministically by largest remainder/stable studio ID. The sum of actual awards cannot exceed eligible prize slots. Nonwinners retain zero. Original registered publisher gets all their studio's award and control regardless of public credit. Results freeze on explicit voting close.

## Redesign and rounding

Revenue10000bps across six responsibilities; control separately10000bps across those six plus common/open bucket; independent credit selections/community acknowledgment and access policy. Equal-person first divides among assigned people and then across combined responsibilities; equal-role treats six tasks equally. Every member may draft a suggestion, facilitator saves shared proposal, any save increments revision and clears approvals. Strict majority of all studio members3/4,3/5,4/6; disconnected members remain in denominator. Facilitator submits, or host labels unresolved inclusion with reason; missing proposals explicitly excluded. Final proposal versions freeze at redesign close.

Aggregate each valid submitted studio equally, including nonwinning/music-excluded studios. Preserve exact sums/count. For revenue and independently control: floor means, distribute remaining bps in decreasing fractional remainder, stable role order `melody,drums,bass,harmony,remix,publishing,common`. No floating-point drift. Credits included when at least50% endorse (ties included), distribution shown for access policy. No proposals means no aggregate, never zero-imputed shares.

For each original award, allocate cents to canonical roles by largest remainder and stable role order, then add a combined person's roles. This role-first rounding order is deliberate and documented; person totals exactly equal studio award. Common control never receives money. Before/after tables keep revenue, control, and credit independent. Nonwinner actual stays0; $1500 preview labeled hypothetical only.

## Audio and security

Musical data—not raw audio—is synchronized. Shared original native Web Audio graph supports local realtime audition and OfflineAudioContext final renders. Every release has fixed four-bar9.6-second music plus equal1.2-second effect tail at100BPM. Normalized48kHz stereo16bitPCM WAV; final host uses rendered buffers. Browser audio needs a gesture; output is one designated browser and stops on inappropriate stage change. Exact sample bytes across different browser engines are not guaranteed.

256-bit opaque credentials hashed at rest, independent host setup key, bounded schemas and input/event sizes, NAT-aware per-IP/per-principal rate limits, strict Origin checks for WebSockets and explicit CORS for polling/API. Bearer credentials do not depend on cross-site cookies; URL fragments contain only short-lived purpose-specific invitations, never host/player tokens. CSP and security headers, plain text/React escaping, own artwork and no remote assets. Code is public, so stage secrecy is network/UI behavior, not concealment of the public game concept. Data and key files are private/gitignored, never part of static output. No automatic tunnel or firewall change.
