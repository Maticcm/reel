/** A response belongs to the session that issued it, not whichever user is active now. */
export function unauthorizedSessionTarget(
  sessions: Record<string, { accessToken: string }>,
  activeServer: string | null,
  failedUrl: string,
  failedToken?: string
): string | null {
  const url = failedUrl.replace(/\/+$/, '');
  const target = url
    ? Object.keys(sessions)
        .sort((a, b) => b.length - a.length)
        .find(
          (server) => url === server || url.startsWith(`${server}/`) || url.startsWith(`${server}?`)
        )
    : activeServer;
  return target &&
    sessions[target] &&
    (!failedToken || sessions[target].accessToken === failedToken)
    ? target
    : null;
}
