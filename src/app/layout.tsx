import type { Metadata } from "next";
import type { ReactNode } from "react";
import "highlight.js/styles/github-dark.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "My AI",
  description: "A lightweight local chat UI for Ollama",
};

// Sets the theme before first paint so there's no light/dark flash
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem("myai-settings")||"{}");var t=(s.state&&s.state.settings&&s.state.settings.theme)||"system";if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
