import { useState, type PointerEvent } from "react";

import type { LabProps } from "./lab";

export function Camera({ spec, respond }: LabProps) {
  const [x, move] = useState(56),
    [source, light] = useState(50),
    [fill, reflect] = useState(0);
  const [ev, expose] = useState(spec.mode === "lens" ? 1.5 : 0),
    [blur, soften] = useState(0);
  function set(field: string, value: number) {
    if (field === "x") move(value);
    if (field === "source") light(value);
    if (field === "fill") reflect(value);
    if (field === "ev") expose(value);
    if (field === "blur") soften(value);
    const ok =
      spec.mode === "light"
        ? (field === "source" ? value : source) <= 33 &&
          (field === "fill" ? value : fill) >= 50
        : spec.mode === "frame"
          ? Math.abs(value - 33) <= 4
          : Math.abs(field === "ev" ? value : ev) <= 0.3 &&
            (field === "blur" ? value : blur) >= 60;
    const miss = {
      light: "看看杯柄内侧的阴影，试着用左侧的光配合右侧补光。",
      frame:
        value < 29
          ? "向右挪一点，对准左边的竖线。"
          : "试试再向左移，给右侧杯柄留出空间。",
      lens: "比较背景树叶和杯身纹理，兼顾虚化与曝光。",
    };
    respond(
      ok,
      ok
        ? spec.mode === "frame"
          ? "杯身落在左侧三分线上，右侧给杯柄和投影留下了空间。"
          : spec.mode === "light"
            ? "左侧受光，右侧阴影也保留了细节。"
            : "杯身的纹理回来了，柔化的背景衬出了主体。"
        : miss[spec.mode as keyof typeof miss],
    );
  }
  function range(
    title: string,
    field: string,
    value: number,
    min = 0,
    max = 100,
    step = 1,
  ) {
    return (
      <label>
        {title}
        <span aria-hidden="true">
          {value}
          {field === "ev" ? " EV" : "%"}
        </span>
        <input
          type="range"
          aria-label={title}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => set(field, e.currentTarget.valueAsNumber)}
        />
      </label>
    );
  }
  function point(e: PointerEvent<SVGSVGElement>) {
    if (spec.mode !== "frame") return;
    const r = e.currentTarget.getBoundingClientRect();
    set(
      "x",
      Math.max(
        20,
        Math.min(75, Math.round(((e.clientX - r.left) * 100) / r.width)),
      ),
    );
  }
  const frame = spec.mode === "frame",
    sun = spec.mode === "light" ? source : 15;
  return (
    <>
      <svg
        className="cameraScene"
        viewBox="0 0 640 330"
        role="img"
        aria-label="窗边静物模拟取景框"
        data-drag={frame}
        onPointerDown={(e) => {
          if (frame) {
            e.currentTarget.setPointerCapture(e.pointerId);
            point(e);
          }
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
        }}
        style={{ filter: "brightness(" + Math.pow(2, ev * 0.58) + ")" }}
      >
        <defs>
          <linearGradient id="gardenSky" x2="0" y2="1">
            <stop stopColor="#8bbdad" />
            <stop offset="1" stopColor="#ffea9b" />
          </linearGradient>
          <linearGradient id="oak">
            <stop stopColor="#f5cd87" />
            <stop offset=".5" stopColor="#deb57b" />
            <stop offset="1" stopColor="#946449" />
          </linearGradient>
          <linearGradient
            id="porcelain"
            x1={sun + "%"}
            x2={sun < 50 ? "100%" : "0%"}
          >
            <stop stopColor="#fffbea" />
            <stop offset=".48" stopColor="#f4e0b6" />
            <stop
              offset=".94"
              stopColor={"hsl(186 14% " + (33 + fill * 0.48) + "%)"}
            />
            <stop offset="1" stopColor="#e6e1cb" />
          </linearGradient>
          <radialGradient id="glow">
            <stop stopColor="#fffacf" stopOpacity=".88" />
            <stop offset="1" stopColor="#ffefaa" stopOpacity="0" />
          </radialGradient>
          <filter id="softLeaves">
            <feGaussianBlur stdDeviation={blur * 0.13 + 0.7} />
          </filter>
        </defs>
        <rect width="640" height="330" fill="url(#gardenSky)" />
        <g filter="url(#softLeaves)">
          <path d="M-8 168 Q160 3 311 136T660 52 V239H-8Z" fill="#579475" />
          {Array.from({ length: 108 }, (_, i) => (
            <ellipse
              key={i}
              rx={14 + (i % 21)}
              ry={6 + (i % 10)}
              fill={
                [
                  "#175444",
                  "#d7df63",
                  "#f6ec83",
                  "#73aa5c",
                  "#22664b",
                  "#a6c954",
                ][i % 6]
              }
              opacity={0.38 + (i % 5) * 0.12}
              transform={
                "translate(" +
                (((i * 137) % 680) - 20) +
                "," +
                (((i * 67 + i * i) % 250) - 15) +
                ") rotate(" +
                (i % 2 ? -34 : 23) +
                ")"
              }
            />
          ))}
          <path
            stroke="#fcf1d0"
            strokeWidth="19"
            d="M115 0V230M510 0V230M0 70H640M0 207H640"
          />
          <path
            stroke="#856b42"
            strokeWidth="4"
            d="M126 0V230M521 0V230M0 82H640"
          />
          <path
            d="M0 0H65L92 214H0ZM640 0H578L554 214H640Z"
            fill="#133e38"
            opacity=".85"
          />
        </g>
        <rect y="210" width="640" height="120" fill="url(#oak)" />
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={
              "M" +
              (((i * 131) % 640) - 96) +
              " " +
              (214 + i * 8) +
              "l" +
              (110 + i * 7) +
              " -4"
            }
            stroke="#7a5935"
            strokeWidth={(i % 4) + 1}
            opacity=".2"
          />
        ))}
        <ellipse cx={sun * 6.4} cy="84" rx="271" ry="237" fill="url(#glow)" />
        <g transform={"translate(" + x * 6.4 + " 0)"}>
          <ellipse
            cx={(50 - sun) * 1.8}
            cy="270"
            rx={80 + Math.abs(sun - 50) * 1.5}
            ry="18"
            fill="#523927"
            opacity={0.46 - fill * 0.002}
          />
          <ellipse cy="268" rx="81" ry="12" fill="#302819" opacity=".46" />
          <path
            d="M60 157Q126 125 113 190Q107 222 62 220"
            stroke={
              sun > 52 ? "#f9ebcc" : "hsl(175 13% " + (42 + fill * 0.4) + "%)"
            }
            strokeWidth="16"
            fill="none"
          />
          <path
            d="M-80 128L-67 242Q-65 271 0 271T67 242L80 128Z"
            fill="url(#porcelain)"
          />
          <path
            d="M-75 173Q0 211 75 173M-71 222Q0 258 71 222"
            fill="none"
            stroke="#528677"
            strokeWidth="5"
          />
          <path d="M-14 207L17 199L0 222L-2 211Z" fill="#174f43" />
          <ellipse
            cy="128"
            rx="80"
            ry="21"
            fill="#fffbeb"
            stroke="#d5c196"
            strokeWidth="2"
          />
          <ellipse cy="131" rx="71" ry="15" fill="#865032" />
          <path
            d="M-34 129Q0 107 39 133Q4 146 -17 132T20 129"
            fill="none"
            stroke="#efc788"
            strokeWidth="4"
          />
        </g>
        {frame && (
          <path
            d="M213 0V330M427 0V330M0 110H640M0 220H640"
            stroke="white"
            strokeWidth="2"
            opacity=".9"
          />
        )}
      </svg>
      <div className="lensSliders">
        {spec.mode === "light" ? (
          <>
            {range("光源位置", "source", source)}
            {range("反光板补光", "fill", fill)}
          </>
        ) : frame ? (
          range("横向位置", "x", x, 20, 75)
        ) : (
          <>
            {range("曝光", "ev", ev, -2, 2, 0.1)}
            {range("背景虚化", "blur", blur)}
          </>
        )}
      </div>
    </>
  );
}
