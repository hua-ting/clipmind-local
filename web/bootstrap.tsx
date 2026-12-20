import { createRoot } from "react-dom/client";
import "./style.css";
import { redirectStudio, standalone } from "./studio-link";
import { Welcome } from "./welcome";

const root = createRoot(document.getElementById("root")!);
let loading = false;

function openPlatform() {
  if (redirectStudio() || loading) return;
  if (
    !standalone &&
    (!location.hash || location.hash === "#welcome") &&
    !new URLSearchParams(location.search).has("media")
  ) {
    root.render(<Welcome />);
    return;
  }
  loading = true;
  if (!document.querySelector(".welcome"))
    root.render(<p role="status">正在打开学习平台…</p>);
  import("./main")
    .then(({ Client }) => {
      window.removeEventListener("hashchange", openPlatform);
      root.render(<Client />);
    })
    .catch(() => {
      loading = false;
      root.render(
        <div className="cm readingStatus">
          <h1>学习平台加载失败</h1>
          <p>请确认本机服务仍在运行。</p>
          <button className="primary" onClick={() => location.reload()}>
            重新加载
          </button>
        </div>,
      );
    });
}
window.addEventListener("hashchange", openPlatform);
openPlatform();
