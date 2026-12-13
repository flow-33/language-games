"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, animate } from "framer-motion";

type MotionCardProps = {
  className?: string;
  children: React.ReactNode;
  delay?: number;
};

export function MotionCard({ className, children, delay = 0 }: MotionCardProps) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: "easeOut", delay }}
      whileHover={{ y: -2, boxShadow: "0 18px 40px rgba(15,23,42,0.08)" }}
    >
      {children}
    </motion.div>
  );
}

type AnimatedNumberProps = {
  value: number;
  className?: string;
};

export function AnimatedNumber({ value, className }: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const latest = useRef(value);

  useEffect(() => {
    const controls = animate(latest.current, value, {
      duration: 0.4,
      ease: "easeOut",
      onUpdate: (v) => setDisplay(Math.round(v as number)),
    });

    latest.current = value;
    return () => controls.stop();
  }, [value]);

  return <span className={className}>{display}</span>;
}

type FadeSwitchProps = {
  activeKey: string | number;
  children: (key: string | number) => React.ReactNode;
};

export function FadeSwitch({ activeKey, children }: FadeSwitchProps) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={activeKey}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        {children(activeKey)}
      </motion.div>
    </AnimatePresence>
  );
}


