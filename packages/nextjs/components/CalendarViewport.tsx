import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { grid, utcDate, type Activity } from "~~/lib/activity";
export type CalendarPosition = {
  get: (key: string, fallback: number) => number;
  set: (key: string, ratio: number) => void;
};
export function CalendarViewport({
  data,
  position,
  comparison,
  children,
}: {
  data: Activity;
  position: CalendarPosition;
  comparison?: boolean;
  children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState("");
  useLayoutEffect(() => {
    const node = el.current!;
    const key = [data.profile.fid, data.period, data.anchor].join("/");
    const { cells, columns } = grid(data.days);
    const fmt = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

    function update() {
      const max = node.scrollWidth - node.clientWidth;
      if (max <= 0) {
        setRange("");
        return;
      }
      position.set(key, node.scrollLeft / max);
      const unit = node.scrollWidth / (32 + 17 * columns);
      const shown = cells.filter((c) => {
        const x = (32 + 17 * c.column + 7.5) * unit - node.scrollLeft;
        return x >= 0 && x < node.clientWidth;
      });
      if (shown.length) setRange(fmt.formatRange(utcDate(shown[0].date), utcDate(shown[shown.length - 1].date)));
    }
    function restore() {
      node.scrollLeft = position.get(key, data.period === "365" ? 1 : 0) * (node.scrollWidth - node.clientWidth);
      update();
    }
    restore();
    const observer = new ResizeObserver(restore);
    observer.observe(node);
    node.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, [data, position]);
  return (
    <>
      {range && <div className="calendar-range">↔ {range} · UTC</div>}
      <div ref={el} className={"chart-scroll" + (comparison ? " comparison-scroll" : "")} data-testid="activity-graph">
        {children}
      </div>
    </>
  );
}
