import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Stage } from "../shared/types";
import { chapter } from "./experience";

const Navigation = createContext<(id: string) => void>(() => {});
export const useTaskNavigation = () => useContext(Navigation);

export interface TaskScreen {
  menu?: boolean;
  id: string;
  title: string;
  description?: string;
  content: ReactNode;
}

/** One visible task at a time. Retain mounted editors when visiting another view. */
export function TaskFlow({
  screens,
  initial,
  label = "Activity",
  homeLabel = "Your task",
  onChange,
  menuText = "More options",
  compactIntro = false,
}: {
  screens: TaskScreen[];
  initial?: string;
  label?: string;
  homeLabel?: string;
  onChange?: (id: string) => void;
  menuText?: string;
  compactIntro?: boolean;
}) {
  const [selected, setSelected] = useState(initial || screens[0]?.id);
  const [menu, setMenu] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const active = screens.find((s) => s.id === selected) || screens[0];
  const compact = compactIntro && !menu && active?.id === screens[0]?.id;
  const go = (id: string) => {
    setSelected(id);
    setMenu(false);
    onChange?.(id);
  };
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [active?.id, menu]);
  return (
    <Navigation.Provider value={go}>
      <section className="task-flow" aria-label={label}>
        <div className="task-navigation">
          {active?.id !== screens[0]?.id && !menu ? (
            <button onClick={() => go(screens[0].id)}>← {homeLabel}</button>
          ) : menu ? (
            <button
              onClick={() => {
                setMenu(false);
                onChange?.(active.id);
              }}
            >
              ← Back
            </button>
          ) : compact ? (
            <h2
              ref={heading}
              tabIndex={-1}
              className="task-heading compact-task-heading"
            >
              {active?.title}
            </h2>
          ) : (
            <span className="eyebrow">{label}</span>
          )}
          {screens.length > 1 && !menu && (
            <button
              onClick={() => {
                setMenu(true);
                onChange?.("menu");
              }}
              aria-label={`More ${label.toLowerCase()} options`}
            >
              {menuText}
            </button>
          )}
        </div>
        {!compact && (
          <h2 ref={heading} tabIndex={-1} className="task-heading">
            {menu ? "What would you like to do?" : active?.title}
          </h2>
        )}
        {menu && (
          <nav className="task-menu" aria-label={`${label} destinations`}>
            {screens
              .filter((s) => s.menu !== false)
              .map((s) => (
                <button key={s.id} onClick={() => go(s.id)}>
                  <strong>{s.title}</strong>
                  {s.description && <small>{s.description}</small>}
                </button>
              ))}
          </nav>
        )}
        {screens.map((s) => (
          <div
            key={s.id}
            hidden={menu || s.id !== active?.id}
            data-task-screen={s.id}
          >
            {s.content}
          </div>
        ))}
      </section>
    </Navigation.Provider>
  );
}

export function TaskLink({
  to,
  children,
  primary = false,
}: {
  to: string;
  children: ReactNode;
  primary?: boolean;
}) {
  const go = useTaskNavigation();
  return (
    <button
      type="button"
      className={primary ? "primary" : ""}
      onClick={() => go(to)}
    >
      {children}
    </button>
  );
}

export function Journey({ stage }: { stage: Stage }) {
  const index = chapter(stage);
  const names = [
    "Join",
    "Create",
    "Remix",
    "Release",
    "Listen",
    "Discover",
    "Redesign",
  ];
  return (
    <nav className="journey" aria-label="Workshop progress">
      <span>
        Step {index + 1} of {names.length}
      </span>
      <strong aria-current="step">{names[index]}</strong>
      <span className="journey-dots" aria-hidden="true">
        {names.map((name, i) => (
          <i key={name} className={i <= index ? "reached" : ""} />
        ))}
      </span>
    </nav>
  );
}

export function useCompact() {
  const [compact, setCompact] = useState(
    () => matchMedia("(max-width: 600px)").matches,
  );
  useEffect(() => {
    const query = matchMedia("(max-width: 600px)");
    const change = () => setCompact(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return compact;
}

export function readPrivateDraft<T>(
  key: string,
  revision: number | string,
): T | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "null");
    return stored?.revision === revision ? (stored.value as T) : null;
  } catch {
    return null;
  }
}
export function writePrivateDraft(
  key: string,
  value: unknown,
  revision: number | string,
) {
  try {
    localStorage.setItem(key, JSON.stringify({ value, revision }));
  } catch {
    /* Storage unavailable: live saving remains usable. */
  }
}
export function clearPrivateDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Private browsing may restrict storage. */
  }
}

export function FocusDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      opener?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal focus-dialog"
      aria-labelledby={id}
      onCancel={onClose}
    >
      <button className="modal-close" onClick={onClose} autoFocus>
        ← Back to activity
      </button>
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  );
}
