import { useRef, useState } from "react";
import { TaskLink } from "./journey";
import "./tutorial.css";

const STARTER = [true, false, true, false, false, true, false, true];
const labels = ["Kick", "Clap"];
const steps = ["Tap a pattern", "Save your work", "Play with your studio"];

function Pattern({
  pattern,
  onToggle,
  preview,
}: {
  pattern: boolean[];
  onToggle: (index: number) => void;
  preview: boolean;
}) {
  return (
    <div
      className={"tour-pattern" + (preview ? " tour-previewing" : "")}
      role="group"
      aria-label="Practice beat pattern"
    >
      <span />
      {[1, 2, 3, 4].map((beat) => (
        <span key={beat} className="tour-beat-number">
          {beat}
        </span>
      ))}
      {labels.map((label, row) => (
        <div className="tour-pattern-row" key={label}>
          <span className="tour-instrument">{label}</span>
          {[0, 1, 2, 3].map((column) => {
            const index = row * 4 + column;
            return (
              <button
                type="button"
                key={index}
                className={"tour-pad tour-beat-" + column}
                aria-label={label + ", beat " + (column + 1)}
                aria-pressed={pattern[index]}
                onClick={() => onToggle(index)}
              >
                <span aria-hidden="true">{pattern[index] ? "●" : "·"}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Optional, silent interaction demo. Nothing is sent to a live room or saved. */
export function Tutorial() {
  const [step, setStep] = useState(0);
  const [pattern, setPattern] = useState(STARTER);
  const [saved, setSaved] = useState<boolean[] | null>(null);
  const [preview, setPreview] = useState(false);
  const [finished, setFinished] = useState(false);
  const [answer, setAnswer] = useState<"me" | "host" | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const dirty = !saved || pattern.some((on, i) => on !== saved[i]);

  const toggle = (index: number) => {
    setPattern((old) => old.map((on, i) => (index === i ? !on : on)));
    setFinished(false);
  };
  const go = (next: number) => {
    setStep(next);
    setPreview(false);
    requestAnimationFrame(() => title.current?.focus());
  };
  const restart = () => {
    setPattern(STARTER);
    setSaved(null);
    setFinished(false);
    setAnswer(null);
    go(0);
  };

  return (
    <section
      className="tutorial"
      aria-label="Interactive workshop introduction"
    >
      <p className="tour-intro">About 1 minute · silent demo · no commitment</p>
      <ol className="tour-steps" aria-label="Tutorial progress">
        {steps.map((name, index) => (
          <li key={name} aria-current={step === index ? "step" : undefined}>
            <span className={index <= step ? "tour-step-active" : ""}>
              {index + 1}
            </span>
            <span>{name}</span>
          </li>
        ))}
      </ol>
      <div className="tour-lesson">
        <h3 ref={title} tabIndex={-1}>
          {steps[step]}
        </h3>
        {step === 0 ? (
          <>
            <p>
              Think of each square as a moment in a repeating beat. Tap to turn
              a hit on or off, then try a visual preview.
            </p>
            <Pattern pattern={pattern} onToggle={toggle} preview={preview} />
            <button
              type="button"
              className="tour-preview"
              aria-pressed={preview}
              onClick={() => setPreview(!preview)}
            >
              {preview
                ? "Stop visual preview"
                : "Preview pattern (visual only)"}
            </button>
            <p className="tour-feedback" role="status">
              {pattern.filter(Boolean).length} hits selected.{" "}
              {preview
                ? "The pattern repeats from left to right."
                : "Your example is separate from any real music."}
            </p>
          </>
        ) : step === 1 ? (
          <>
            <p>
              Save only keeps you editing. Finish saves your part and tells your
              studio you are ready. Try both actions here.
            </p>
            <Pattern pattern={pattern} onToggle={toggle} preview={false} />
            <p className="tour-feedback" role="status">
              {finished
                ? "Ready! In a real workshop, your studio and host can see your progress."
                : dirty
                  ? "Unsaved changes · your current pattern is a draft."
                  : "Saved · try changing one square and saving again."}
            </p>
            <div className="tour-actions">
              <button
                type="button"
                data-guide={dirty}
                onClick={() => {
                  setSaved([...pattern]);
                  setFinished(false);
                }}
              >
                Save only
              </button>
              <button
                type="button"
                className="primary"
                data-guide={!dirty && !finished}
                onClick={() => {
                  setSaved([...pattern]);
                  setFinished(true);
                }}
              >
                Finish example ✓
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Everyone has a role. Create your part, listen with your studio,
              and vote when the host opens voting.
            </p>
            <p>
              If you get stuck, use <strong>Help &amp; options</strong> to ask
              the host for help. Your work stays yours while you wait.
            </p>
            <fieldset className="tour-question">
              <legend>Who moves everyone to the next activity?</legend>
              <button
                type="button"
                aria-pressed={answer === "me"}
                onClick={() => setAnswer("me")}
              >
                Each participant
              </button>
              <button
                type="button"
                aria-pressed={answer === "host"}
                onClick={() => setAnswer("host")}
              >
                The host
              </button>
            </fieldset>
            <p className="tour-feedback" role="status">
              {answer === "host"
                ? "Exactly. The host controls workshop timing; finishing your part does not skip ahead."
                : answer === "me"
                  ? "Not quite. You can finish your own task, but the host starts the next activity for everyone."
                  : "Choose one to check your understanding."}
            </p>
          </>
        )}
      </div>
      <div className="tour-actions">
        {step > 0 && (
          <button type="button" onClick={() => go(step - 1)}>
            ← Back
          </button>
        )}
        {step < steps.length - 1 ? (
          <button
            type="button"
            className="primary"
            onClick={() => go(step + 1)}
          >
            {step === 0 ? "Next: save your work →" : "Next: play together →"}
          </button>
        ) : (
          <TaskLink to="entry" primary>
            Return to get started →
          </TaskLink>
        )}
      </div>
      <button type="button" className="tour-reset" onClick={restart}>
        Restart tutorial
      </button>
    </section>
  );
}
