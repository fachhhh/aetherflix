import React from "react";
import ReactDOM from "react-dom/client";
import "./i18n";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import "./styles/global.css";
import { initWebAdapter } from "./utils/webAdapter";

initWebAdapter();

const rootEl = document.getElementById("root");
if (rootEl) rootEl.removeAttribute("data-boot");
ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
