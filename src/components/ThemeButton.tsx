"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";

export function ThemeButton() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    try {
      setLight(localStorage.getItem("musicsync-theme") === "light");
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
  }, [light]);
  return (
    <motion.button
      type="button"
      className="theme-btn"
      whileTap={{ scale: 0.85, rotate: 40 }}
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      onClick={() => {
        setLight(!light);
        try {
          localStorage.setItem("musicsync-theme", light ? "dark" : "light");
        } catch {}
      }}
    >
      {light ? "🌙" : "☀️"}
    </motion.button>
  );
}
