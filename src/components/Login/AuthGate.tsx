import { useEffect, useState, type ReactNode } from "react";
import { supabase, startSync } from "../../utils/cloudSync";
import "./AuthGate.css";

/**
 * Shows the app only once someone is signed in and this device has caught
 * up with the cloud. Sign-in is by email: a 6-digit code is sent there and
 * typed back in — no password.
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
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim() });
    setBusy(false);
    if (error) setMessage(error.message);
    else {
      setSent(true);
      setMessage("이메일로 받은 6자리 코드를 입력하세요.");
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    // On success the gate's auth listener takes over.
    if (error) setMessage("코드가 맞지 않거나 만료됐어요. 다시 시도하세요.");
  };

  return (
    <div className="auth-gate">
      <form className="auth-gate__box" onSubmit={sent ? verify : sendCode}>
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
          <input
            className="auth-gate__input"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6자리 코드"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            required
          />
        )}
        <button className="auth-gate__button" type="submit" disabled={busy}>
          {sent ? "로그인" : "코드 받기"}
        </button>
        {sent && (
          <button
            type="button"
            className="auth-gate__link"
            onClick={() => {
              setSent(false);
              setCode("");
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
