import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/outfit";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import "./terminal.css";
import App from "./App";
import { LandingLangProvider } from "./landingLang";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LandingLangProvider>
      <App />
    </LandingLangProvider>
  </React.StrictMode>
);
