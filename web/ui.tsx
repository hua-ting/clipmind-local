import {
  Component,
  Suspense,
  type PropsWithChildren,
  type ComponentProps,
} from "react";
import { BookOpen } from "lucide-react";

export function Action({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={("primary " + className).trim()}
      {...props}
    />
  );
}
export function Sheet({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={("cmPanel " + className).trim()} {...props} />;
}
export function SkipToContent() {
  return (
    <button
      className="skipReader"
      onClick={() => document.querySelector("main")?.focus()}
    >
      跳到正文
    </button>
  );
}
export function ReadingStatus({ children }: PropsWithChildren) {
  return (
    <div className="readingStatus cm" aria-live="polite">
      <BookOpen aria-hidden="true" />
      {children}
    </div>
  );
}
class LoadBoundary extends Component<PropsWithChildren> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <ReadingStatus>
        <h2>暂时无法打开这部分内容</h2>
        <p>请检查连接后重试。</p>
        <Action onClick={() => location.reload()}>重新加载</Action>
      </ReadingStatus>
    ) : (
      this.props.children
    );
  }
}
export function Chapter({ children }: PropsWithChildren) {
  return (
    <LoadBoundary>
      <Suspense fallback={<p role="status">正在翻页…</p>}>{children}</Suspense>
    </LoadBoundary>
  );
}
