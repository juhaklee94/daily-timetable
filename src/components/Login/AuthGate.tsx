import { useEffect, useState, type ReactNode } from "react";
import { supabase, startSync } from "../../utils/cloudSync";
import { parseLoginLink } from "../../utils/loginLink";
import "./AuthGate.css";

/**
 * Shows the app only once someone is signed in and this device has caught
 * up with the cloud. Sign-in is by email: a sign-in link is sent there
 * (Supabase's standard Magic Link) — no password.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "signedOut" | "ready">("checking");

  useEffect(() => {
    let started = false;
    const begin = async (userId: string) => {
      if (started) return;
      started = true;
      await startSync(userId);
      setState("ready");
    };
    // Works offline too: the session is kept on this device.
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void begin(data.session.user.id);
      else setState("signedOut");
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) void begin(session.user.id);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (state === "ready") return <>{children}</>;
  if (state === "checking") return <div className="auth-gate" />;
  return <LoginForm />;
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const sendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Back to this same page, which then picks up the sign-in.
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    });
    setBusy(false);
    if (error) setMessage(error.message);
    else setSent(true);
  };

  // For the app opened from the Dock / Home Screen: the email's link
  // opens in the browser instead, so the link can be pasted in here.
  const signInWithLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLoginLink(link);
    if (!parsed) {
      setMessage("메일의 로그인 링크 전체를 붙여넣으세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } =
      "tokenHash" in parsed
        ? await supabase.auth.verifyOtp({ token_hash: parsed.tokenHash, type: parsed.type })
        : await supabase.auth.setSession({ access_token: parsed.accessToken, refresh_token: parsed.refreshToken });
    setBusy(false);
    // On success the gate's auth listener takes over.
    if (error) setMessage("링크가 만료됐거나 이미 쓰였어요. 새 링크를 받으세요.");
  };

  return (
    <div className="auth-gate">
      <form className="auth-gate__box" onSubmit={sent ? signInWithLink : sendLink}>
        <h1 className="auth-gate__title">Daily Timetable</h1>
        <input
          className="auth-gate__input"
          type="email"
          placeholder="이메일"
          autoComplete="email"
          value={email}
          disabled={sent}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {sent && (
          <>
            <p className="auth-gate__message">
              이메일로 로그인 링크를 보냈어요. 링크를 누르면 로그인돼요.
              <br />
              앱 아이콘으로 열었다면, 링크를 복사해 아래에 붙여넣으세요.
            </p>
            <input
              className="auth-gate__input"
              placeholder="로그인 링크 붙여넣기"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              required
            />
          </>
        )}
        <button className="auth-gate__button" type="submit" disabled={busy}>
          {sent ? "링크로 로그인" : "로그인 링크 받기"}
        </button>
        {sent && (
          <button
            type="button"
            className="auth-gate__link"
            onClick={() => {
              setSent(false);
              setLink("");
              setMessage("");
            }}
          >
            이메일 다시 입력
          </button>
        )}
        {message && <p className="auth-gate__message">{message}</p>}
      </form>
    </div>
  );
}
