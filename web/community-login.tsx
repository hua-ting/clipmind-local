import type { FormEvent } from "react";

export type LoginAction = "login" | "register";

export function CommunityLoginForm({
  action,
  busy,
  onSubmit,
  onClose,
}: {
  action: LoginAction;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  return (
    <form className="recommendForm" onSubmit={onSubmit}>
      <label>
        用户名
        <input
          disabled={busy}
          name="username"
          required
          pattern="[A-Za-z0-9_]{3,24}"
          autoComplete="username"
        />
      </label>
      <label>
        密码
        <input
          disabled={busy}
          name="password"
          required
          minLength={10}
          maxLength={128}
          type="password"
          autoComplete={
            action === "login" ? "current-password" : "new-password"
          }
        />
      </label>
      <div className="recommendActions">
        <button className="primary" disabled={busy}>
          {action === "login" ? "登录账号" : "创建账号"}
        </button>
        <button type="button" disabled={busy} onClick={onClose}>
          关闭
        </button>
      </div>
    </form>
  );
}
