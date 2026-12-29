import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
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
  footer?: ReactNode;
  hideHeader?: boolean;
}

export function ScrollCue({
  target,
  resetKey,
}: {
  target: RefObject<HTMLElement | null>;
  resetKey: string;
}) {
  const [position, setPosition] = useState<"none" | "down" | "up">("none");
  const cue = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const check = () => {
      const overflow = el.scrollHeight - el.clientHeight;
      const scrollable =
        el.getClientRects().length > 0 &&
        ["auto", "scroll"].includes(getComputedStyle(el).overflowY);
      // Avoid the cue itself creating a scrollable region that otherwise fits.
      const reserved = cue.current?.offsetHeight
        ? cue.current.offsetHeight + 6
        : 0;
      const next =
        !scrollable || overflow < reserved + 8
          ? "none"
          : el.scrollTop < overflow - 8
            ? "down"
            : "up";
      setPosition((old) => (old === next ? old : next));
    };
    const observer = new ResizeObserver(check);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    const mutation = new MutationObserver(check);
    mutation.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "open"],
    });
    el.addEventListener("scroll", check, { passive: true });
    check();
    return () => {
      observer.disconnect();
      mutation.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [target, resetKey]);
  return position === "none" ? null : (
    <button
      ref={cue}
      className="scroll-cue"
      onClick={() => {
        const el = target.current;
        if (el)
          el.scrollTo({
            top:
              position === "up"
                ? 0
                : Math.min(
                    el.scrollHeight,
                    el.scrollTop + Math.max(100, el.clientHeight - 48),
                  ),
            behavior: "instant",
          });
      }}
    >
      {position === "down" ? "Scroll down for more ↓" : "Back to top ↑"}
    </button>
  );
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
  hideHomeHeader = false,
  hideMenu = false,
  hideNavigation = false,
}: {
  screens: TaskScreen[];
  initial?: string;
  label?: string;
  homeLabel?: string;
  onChange?: (id: string) => void;
  menuText?: string;
  compactIntro?: boolean;
  hideHomeHeader?: boolean;
  hideMenu?: boolean;
  hideNavigation?: boolean;
}) {
  const [selected, setSelected] = useState(initial || screens[0]?.id);
  const [menu, setMenu] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const active = screens.find((s) => s.id === selected) || screens[0];
  const home = !menu && active?.id === screens[0]?.id;
  const compact = compactIntro && home && !hideNavigation;
  const hideHeader = (!menu && active?.hideHeader) || (hideHomeHeader && home);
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
    if (pages.current) pages.current.scrollTop = 0;
    if (heading.current) {
      heading.current.focus({ preventScroll: true });
      if (!heading.current.closest(".player-shell"))
        heading.current.scrollIntoView({ block: "start", behavior: "instant" });
    } else pages.current?.focus({ preventScroll: true });
  }, [active?.id, menu]);
  return (
    <Navigation.Provider value={go}>
      <section className="task-flow" aria-label={label}>
        {!hideHeader && !hideNavigation && (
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
            {screens.length > 1 && !menu && !hideMenu && (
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
        )}
        {!hideHeader && !compact && (
          <h2 ref={heading} tabIndex={-1} className="task-heading">
            {menu ? "What would you like to do?" : active?.title}
          </h2>
        )}
        <div className="task-pages" ref={pages} tabIndex={0}>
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
        </div>
        <ScrollCue target={pages} resetKey={menu ? "menu" : active?.id || ""} />
        {!menu && active?.footer && (
          <div className="task-footer">{active.footer}</div>
        )}
      </section>
    </Navigation.Provider>
  );
}

export function TaskLink({
  to,
  children,
  primary = false,
  guide = false,
  onNavigate,
}: {
  to: string;
  children: ReactNode;
  primary?: boolean;
  guide?: boolean;
  onNavigate?: () => void;
}) {
  const go = useTaskNavigation();
  return (
    <button
      type="button"
      className={primary ? "primary" : ""}
      data-guide={guide || undefined}
      onClick={() => {
        onNavigate?.();
        go(to);
      }}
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
