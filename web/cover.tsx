import { courses } from "./courses";

// A literal path per course lets the offline builder embed the same art as the web edition.
export const covers: Record<string, string> = {
  sheet: "/art/sheet.webp",
  photo: "/art/photo.webp",
  english: "/art/english.webp",
  cut: "/art/cut.webp",
  slides: "/art/slides.webp",
  color: "/art/color.webp",
  listen: "/art/listen.webp",
  recall: "/art/recall.webp",
  portrait: "/art/portrait.webp",
  nightshot: "/art/nightshot.webp",
  sequence: "/art/sequence.webp",
  directions: "/art/directions.webp",
  hotel: "/art/hotel.webp",
  mail: "/art/mail.webp",
  clarify: "/art/clarify.webp",
  sort: "/art/sort.webp",
  chart: "/art/chart.webp",
  minutes: "/art/minutes.webp",
  files: "/art/files.webp",
  type: "/art/type.webp",
  grid: "/art/grid.webp",
  icons: "/art/icons.webp",
  sketch: "/art/sketch.webp",
  read: "/art/read.webp",
  errors: "/art/errors.webp",
  focus: "/art/focus.webp",
  closet: "/art/closet.webp",
  packing: "/art/packing.webp",
  weekend: "/art/weekend.webp",
  letters: "/art/letters.webp",
};
for (const c of courses)
  if (!covers[c.id]) throw Error("Missing cover: " + c.id);

export function Cover({ id }: { id: string }) {
  return (
    <img
      className="courseArt"
      alt=""
      loading="lazy"
      width="619"
      height="305"
      src={covers[id] ?? covers.recall}
    />
  );
}
