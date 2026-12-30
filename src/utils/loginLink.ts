/** The sign-in link from the email, pasted in: either the link itself
 * (…/auth/v1/verify?token=…&type=magiclink) or the page it led to
 * (…#access_token=…&refresh_token=…). Null if it's neither. */
export function parseLoginLink(
  text: string,
): { tokenHash: string; type: "magiclink" | "signup" } | { accessToken: string; refreshToken: string } | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const token = url.searchParams.get("token");
  const type = url.searchParams.get("type");
  if (token && (type === "magiclink" || type === "signup")) return { tokenHash: token, type };
  const hash = new URLSearchParams(url.hash.slice(1));
  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  if (accessToken && refreshToken) return { accessToken, refreshToken };
  return null;
}
