/** A server-provided public join base can be a second address of the same
 * server (LAN or HTTPS tunnel). Only a separately configured frontend/backend
 * connection needs a backend override in the invitation. */
export function joinInvitation(
  joinUrl: string,
  backendUrl: string,
  frontendOrigin: string,
) {
  const target = new URL(joinUrl);
  const currentBackend = new URL(backendUrl);
  const separateFrontend =
    currentBackend.origin !== new URL(frontendOrigin).origin;
  const parts = target.hash.slice(1).split("?");
  const params = new URLSearchParams(parts[1]);
  if (separateFrontend && target.origin !== currentBackend.origin) {
    params.set("backend", currentBackend.origin);
  } else {
    params.delete("backend");
  }
  target.hash = parts[0] + (params.size ? "?" + params.toString() : "");
  const effectiveBackend = params.has("backend") ? currentBackend : target;
  const localOnly = [target, effectiveBackend].some((url) =>
    ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(url.hostname),
  );
  return { shareUrl: target.href, localOnly };
}
