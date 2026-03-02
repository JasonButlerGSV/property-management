import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from "@sentry/react";
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

if (process.env.REACT_APP_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.REACT_APP_SENTRY_DSN,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  });
}

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  const RESIZE_OBSERVER_PATTERNS = [
    "ResizeObserver loop completed with undelivered notifications",
    "ResizeObserver loop limit exceeded",
  ];
  const isResizeObserverNoise = (value) => {
    const message = `${value || ""}`;
    return RESIZE_OBSERVER_PATTERNS.some((pattern) => message.includes(pattern));
  };

  const ignoreResizeObserverError = (event) => {
    const message = event?.message || event?.error?.message || "";
    if (isResizeObserverNoise(message)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  const ignoreResizeObserverRejection = (event) => {
    const reasonMessage =
      event?.reason?.message || (typeof event?.reason === "string" ? event.reason : "");
    if (isResizeObserverNoise(reasonMessage)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  window.addEventListener("error", ignoreResizeObserverError, true);
  window.addEventListener("unhandledrejection", ignoreResizeObserverRejection, true);

  const previousOnError = window.onerror;
  window.onerror = function onWindowError(message, source, lineno, colno, error) {
    const text = typeof message === "string" ? message : error?.message || "";
    if (isResizeObserverNoise(text)) {
      return true;
    }
    if (typeof previousOnError === "function") {
      return previousOnError.call(this, message, source, lineno, colno, error);
    }
    return false;
  };

  const originalConsoleError = console.error;
  console.error = (...args) => {
    const first = args[0];
    const text =
      typeof first === "string"
        ? first
        : first && typeof first === "object" && "message" in first
        ? `${first.message || ""}`
        : "";
    if (isResizeObserverNoise(text)) {
      return;
    }
    originalConsoleError(...args);
  };

  if (typeof window.ResizeObserver === "function" && !window.ResizeObserver.__onyxPatched) {
    const NativeResizeObserver = window.ResizeObserver;
    class SafeResizeObserver extends NativeResizeObserver {
      constructor(callback) {
        super((entries, observer) => {
          window.requestAnimationFrame(() => {
            callback(entries, observer);
          });
        });
      }
    }
    SafeResizeObserver.__onyxPatched = true;
    window.ResizeObserver = SafeResizeObserver;
  }
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
