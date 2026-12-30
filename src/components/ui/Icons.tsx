import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

const make = (paths: string[], fill = false) =>
  function Icon(props: P) {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={fill ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    );
  };

export const Icon = {
  Plus: make(["M12 5v14M5 12h14"]),
  X: make(["M18 6 6 18M6 6l12 12"]),
  Panel: make(["M4 5h16v14H4zM9 5v14"]),
  Send: make(["M12 19V5M5 12l7-7 7 7"]),
  Stop: make(["M7 7h10v10H7z"], true),
  Trash: make(["M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"]),
  Pencil: make(["M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"]),
  Copy: make(["M8 8h12v12H8zM4 16V4h12"]),
  Check: make(["M20 6 9 17l-5-5"]),
  Refresh: make(["M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"]),
  Globe: make(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"]),
  Sliders: make(["M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1", "M15 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM9 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"]),
  Sparkle: make(["M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z", "M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16Z"]),
  Chevron: make(["m6 9 6 6 6-6"]),
  ChevronRight: make(["m9 6 6 6-6 6"]),
  Pin: make(["M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"]),
  Search: make(["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM21 21l-5-5"]),
  Download: make(["M12 4v12M7 11l5 5 5-5M5 20h14"]),
  Upload: make(["M12 16V4M7 9l5-5 5 5M5 20h14"]),
  Paperclip: make(["M21.4 11.6 12.8 20a5 5 0 0 1-7.1-7.1l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.6 8.5a2 2 0 0 1-2.8-2.8l7.8-7.8"]),
  FileText: make(["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z", "M14 3v5h5", "M9 13h6M9 17h4"]),
  BookOpen: make(["M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2z", "M22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z"]),
  Image: make(["M4 5h16v14H4z", "M8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z", "m4 17 5-5 4 4 3-3 4 4"]),
  Alert: make(["M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"]),
};
