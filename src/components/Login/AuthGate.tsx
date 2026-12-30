import { useEffect, useState, type ReactNode } from "react";
import { supabase, startSync } from "../../utils/cloudSync";

import "./AuthGate.css";

export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "signedOut" | "ready">("checking");

  const [setup, setSetup] = useState(() => new URLSearchParams(location.search).get("setup") === "password");
  const [account, setAccount] = useState("");

  useEffect(() => {
    let active = true;
    let started = false;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (!session) {
        if (event === "SIGNED_OUT") location.reload();
        else setState("signedOut");
        return;
      }
      setAccount(session.user.email ?? "");
      if (event === "PASSWORD_RECOVERY") setSetup(true);
      if (started) return;
      started = true;
      setState("checking");
      const id = session.user.id;
      setTimeout(() => {
        if (active) void startSync(id).then(() => {
          if (active) setState("ready");
        });
      }, 0);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  if (state === "checking") return <div className="auth-gate">연결 중…</div>;
  if (state === "ready" && !setup) return <>{children}</>;
  return <LoginForm key={state} account={state === "ready" ? account : ""} finish={() => {
    history.replaceState(null, "", location.pathname);
    setSetup(false);
  }} />;
}

function LoginForm({account, finish}: {account: string; finish: () => void}) {
  const [email, setEmail] = useState(account);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (account && password !== confirm) return setMessage("비밀번호가 일치하지 않습니다.");
    setBusy(true);
    setMessage("");
    try {
      const {error} = account
        ? await supabase.auth.updateUser({password})
        : reset
          ? await supabase.auth.resetPasswordForEmail(email.trim(), {
              redirectTo: location.origin + location.pathname + "?setup=password"
            })
          : await supabase.auth.signInWithPassword({email: email.trim(), password});
      if (error) {
        setMessage(error.status === 429 ? "요청 횟수를 초과했습니다. 잠시 후 다시 시도하세요."
          : error.code === "invalid_credentials" ? "이메일과 비밀번호를 확인하세요." : error.message);
      } else if (account) {
        setPassword(""); setConfirm(""); setSaved(true);
      } else if (reset) setMessage("등록된 이메일의 재설정 링크를 열어 주세요.");
    } catch {
      setMessage("인터넷 연결을 확인하고 다시 시도하세요.");
    } finally { setBusy(false); }
  };
  if (saved) return <div className="auth-gate"><div className="auth-gate__box">
    <h1 className="auth-gate__title">비밀번호를 저장했습니다</h1>
    <button className="auth-gate__button" onClick={finish}>시간표 열기</button>
  </div></div>;
  return <div className="auth-gate">
    <form className="auth-gate__box" onSubmit={submit}>
      <h1 className="auth-gate__title">{account ? "비밀번호 설정" : reset ? "비밀번호 재설정" : "Daily Timetable"}</h1>
      <input className="auth-gate__input" type="email" placeholder="이메일" aria-label="이메일"
        autoComplete="username" value={email} readOnly={!!account} onChange={e=>setEmail(e.target.value)} required />
      {!reset && <input className="auth-gate__input" type="password" aria-label="비밀번호"
        placeholder={account ? "새 비밀번호 (8자 이상)" : "비밀번호"} minLength={account ? 8 : 1}
        autoComplete={account ? "new-password" : "current-password"} value={password}
        onChange={e=>setPassword(e.target.value)} required />}
      {account && <input className="auth-gate__input" type="password" aria-label="비밀번호 확인"
        placeholder="새 비밀번호 확인" autoComplete="new-password" value={confirm}
        onChange={e=>setConfirm(e.target.value)} required />}
      <button className="auth-gate__button" type="submit" disabled={busy}>
        {busy ? "처리 중…" : account ? "비밀번호 저장" : reset ? "재설정 메일 받기" : "로그인"}
      </button>
      <button className="auth-gate__link" type="button" disabled={busy} onClick={()=>{
        if (account) return finish();
        setReset(!reset); setMessage(""); setPassword("");
      }}>{account ? "취소" : reset ? "로그인으로 돌아가기" : "비밀번호 설정 · 재설정"}</button>
      {message && <p role="status" className="auth-gate__message">{message}</p>}
    </form>
  </div>;
}
