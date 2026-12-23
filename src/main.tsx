import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./index.css";

// Apply the saved theme before the first paint (dark unless the user chose light).
document.documentElement.classList.toggle("dark", window.localStorage.getItem("dagawie-theme") !== "light");

// Ensure the Dagawie logo is used as the favicon
const existingFavicon = document.querySelector('link[rel="icon"]');
if (existingFavicon instanceof HTMLLinkElement) {
  existingFavicon.href = "/dagawie-logo.jpg";
}

function mountError(message: string) {
  const root = document.getElementById("root");
  if (!root) return;
  root.innerHTML = "";
  const pre = document.createElement("pre");
  pre.style.whiteSpace = "pre-wrap";
  pre.style.wordBreak = "break-word";
  pre.style.padding = "1rem";
  pre.style.background = "rgba(255, 0, 0, 0.08)";
  pre.style.color = "#700";
  pre.textContent = message;
  root.appendChild(pre);
}

// Only replace the page when the app never managed to render. A failed
// request or a stray error after mount is logged, not shown as a blank page.
function appHasRendered() {
  const root = document.getElementById("root");
  return Boolean(root && root.childElementCount > 0);
}

window.addEventListener("error", (event) => {
  console.error("Uncaught error:", event.error || event.message);
  if (!appHasRendered()) mountError(`Uncaught error: ${event.error || event.message}`);
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("Unhandled promise rejection:", event.reason);
  if (!appHasRendered()) mountError(`Unhandled promise rejection: ${event.reason}`);
});

createRoot(document.getElementById("root")!).render(<App />);
