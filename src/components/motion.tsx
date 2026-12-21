import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger);

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Reveal({ children, className = "", y = 26, delay = 0 }: { children: ReactNode; className?: string; y?: number; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!ref.current || reduced()) return;
    gsap.fromTo(ref.current, { y, opacity: 0 }, {
      y: 0, opacity: 1, duration: 0.85, ease: "power3.out", delay, immediateRender: false,
      scrollTrigger: { trigger: ref.current, start: "top 90%", once: true }
    });
  }, { scope: ref });
  return <div ref={ref} className={className}>{children}</div>;
}

export function ScaleFade({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!ref.current || reduced()) return;
    gsap.fromTo(ref.current, { scale: 0.86, opacity: 0.45 }, {
      scale: 1, opacity: 1, ease: "none", immediateRender: false,
      scrollTrigger: { trigger: ref.current, start: "top 95%", end: "center 60%", scrub: true }
    });
  }, { scope: ref });
  return <div ref={ref} className={className}>{children}</div>;
}

export function ScrubText({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const words = text.split(/\s+/).filter(Boolean);
  useGSAP(() => {
    if (!ref.current || reduced()) return;
    const spans = ref.current.querySelectorAll(".scrub-word");
    gsap.fromTo(spans, { opacity: 0.16 }, {
      opacity: 1, stagger: 0.12, ease: "none",
      scrollTrigger: { trigger: ref.current, start: "top 78%", end: "bottom 48%", scrub: 0.6 }
    });
  }, { scope: ref });
  return (
    <p ref={ref} className={`scrub-text ${className}`}>
      {words.map((w, i) => <span key={`${w}-${i}`} className="scrub-word">{w}{i < words.length - 1 ? " " : ""}</span>)}
    </p>
  );
}
