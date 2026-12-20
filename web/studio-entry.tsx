import { createRoot } from "react-dom/client";
import "./style.css";
import { Studio } from "./studio";
import "./theme.css";
import "./reading-room.css";
import "./reading.css";
import "./night.css";
import "./studio.css";
import "./controls.css";

const root = createRoot(document.getElementById("root")!);
root.render(
  <Studio
    onPack={async (parts) => {
      // Load the learning app only for a deliberate handoff. Keep excerpts out of storage and URLs.
      const [{ Client }, { prepareMaterial }] = await Promise.all([
        import("./main"),
        import("./hub"),
      ]);
      history.replaceState(null, "", "/#pack-new/work");
      prepareMaterial(parts);
      root.render(<Client />);
      window.scrollTo(0, 0);
    }}
  />,
);
