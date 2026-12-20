import { useState, type FormEvent } from "react";
import { LogIn, Cloud } from "lucide-react";
import type { LearningProgress, useAccountProgress } from "./account-progress";
import { community } from "./community-api";
import { CommunityLoginForm, type LoginAction } from "./community-login";
import "./account-panel.css";

export function ProgressAccount({
  account,
  browserProgress,
}: {
  account: ReturnType<typeof useAccountProgress>;
  browserProgress: LearningProgress;
}) {
  const [action, setAction] = useState<LoginAction>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importedBy, setImportedBy] = useState("");
  const canImport = Object.values(browserProgress).some(
    (entries) => Object.keys(entries).length > 0,
  );

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (error) {
      setError(error instanceof Error ? error.message : "账号操作失败。");
    } finally {
      setBusy(false);
    }
  }

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await community("session/" + action, "POST", {
        username: form.get("username"),
        password: form.get("password"),
      });
      setAction(undefined);
    });
  }

  return (
    <details
      className="progressAccount"
      id="progress-account"
      onToggle={(e) => {
        if (e.currentTarget.open && account.username) account.sync();
      }}
    >
      <summary
        title={
          account.username ? "账号进度 · " + account.username : "登录同步进度"
        }
      >
        <Cloud aria-hidden="true" />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
          {account.username ? "账号进度 · " + account.username : "登录同步进度"}
        </span>
      </summary>
      <div className="progressAccountBody">
        {account.loading ? (
          <p role="status">正在读取账号进度…</p>
        ) : account.username ? (
          <>
            <p role="status">
              {account.status === "syncing"
                ? "正在同步学习进度…"
                : account.status === "pending"
                  ? "暂时无法同步，将自动重试。"
                  : "学习进度、课程收藏和复习安排会同步到此账号。"}
            </p>
            <div className="progressAccountActions">
              <button
                onClick={account.sync}
                disabled={account.status === "syncing"}
              >
                立即同步
              </button>
              {canImport && importedBy !== account.username && (
                <button
                  disabled={busy}
                  onClick={() => {
                    account.submit(browserProgress);
                    setImportedBy(account.username);
                  }}
                >
                  合并此浏览器的访客记录
                </button>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await community("session/logout", "POST");
                    setImportedBy("");
                  })
                }
              >
                退出账号
              </button>
            </div>
          </>
        ) : (
          <>
            <p>登录后，可在另一台设备接着学。</p>
            {account.status === "pending" && (
              <p role="status">暂时无法连接同步服务。</p>
            )}
            <div className="progressAccountActions">
              <button disabled={busy} onClick={() => setAction("login")}>
                <LogIn aria-hidden="true" />
                登录账号
              </button>
              <button disabled={busy} onClick={() => setAction("register")}>
                注册账号
              </button>
            </div>
            {action && (
              <CommunityLoginForm
                key={action}
                action={action}
                busy={busy}
                onSubmit={authenticate}
                onClose={() => setAction(undefined)}
              />
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
