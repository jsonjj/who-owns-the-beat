import type { Stage } from "../shared/types";
import { chapter } from "./experience";

const stages = [
  "Join",
  "Create",
  "Remix",
  "Release",
  "Listen",
  "Discover",
  "Redesign",
];

/** Read-only presentation of the authoritative workshop chapter. */
export function StudioRail({
  stage,
  playing,
}: {
  stage: Stage;
  playing: boolean;
}) {
  const index = chapter(stage);
  return (
    <aside className="signal-rail" aria-hidden="true">
      <div>
        <div className="rail-kicker">WOTB / STUDIO</div>
        <div className="rail-logo">w●b</div>
        <div className="rail-label">
          WHO OWNS
          <br />
          THE BEAT?
        </div>
      </div>
      <div className={"rail-disc" + (playing ? " is-playing" : "")} />
      <div className="rail-kicker">Session timeline</div>
      <ol className="rail-stages">
        {stages.map((name, i) => (
          <li
            key={name}
            className={i === index ? "current" : i < index ? "done" : ""}
          >
            <b>{i < index ? "✓" : String(i + 1).padStart(2, "0")}</b>
            {name}
          </li>
        ))}
      </ol>
      <div className="rail-progress">
        <span>STAGE {String(index + 1).padStart(2, "0")} / 07</span>
        <div>
          <i style={{ width: `${((index + 1) / stages.length) * 100}%` }} />
        </div>
      </div>
      <div className="rail-bottom">
        MAKE / LISTEN / QUESTION
        <br />
        CLASSROOM STUDIO
      </div>
    </aside>
  );
}

/** A visual readout of real, visible note data, not a second editing state. */
export function PatternMeter({
  active,
  total,
}: {
  active: number;
  total: number;
}) {
  const filled = total > 0 ? Math.round((active / total) * 16) : 0;
  return (
    <div className="studio-readout" aria-hidden="true">
      <span className="readout-label">PATTERN</span>
      <span className="readout-meter">
        {Array.from({ length: 16 }, (_, i) => (
          <i key={i} className={i < filled ? "on" : ""} />
        ))}
      </span>
      <span className="readout-count">
        {active}/{total} ACTIVE
      </span>
    </div>
  );
}
