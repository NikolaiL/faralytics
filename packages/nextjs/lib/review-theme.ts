import type { CSSProperties } from "react";
import type { Chapter } from "./review-selection";

type Theme = {
  origin: [number, number];
  wash: string;
  paper: string;
  ink: string;
  muted: string;
  spark: string;
  lilac: string;
  light: boolean;
};

const dark = { ink: "#fffaff", spark: "#d6ff3f", lilac: "#e0c8ff", muted: "#ded2f6", light: false };
export const chapterThemes: Record<Chapter, Theme> = {
  outgoing: { ...dark, origin: [62, 34], wash: "#462780", paper: "#130c21", muted: "#dbcafc" },
  activity: {
    origin: [100, 5],
    wash: "#83e8cd",
    paper: "#dedaff",
    ink: "#241353",
    spark: "#4b1e99",
    muted: "#483879",
    lilac: "#522d9c",
    light: true,
  },
  responses: {
    origin: [100, 0],
    wash: "#ff769f",
    paper: "#ffb09e",
    spark: "#64104c",
    lilac: "#711449",
    ink: "#2d0c30",
    muted: "#57213c",
    light: true,
  },
  connections: {
    ...dark,
    origin: [0, 75],
    wash: "#095561",
    paper: "#0e1935",
    spark: "#a5ffca",
    lilac: "#87e6ff",
    muted: "#ceecef",
  },
  channels: {
    origin: [5, 5],
    wash: "#ff9e66",
    paper: "#ffe279",
    spark: "#64275a",
    lilac: "#532448",
    ink: "#33162e",
    muted: "#59333c",
    light: true,
  },
  words: { ...dark, origin: [55, 95], wash: "#741b73", paper: "#1b0c36", lilac: "#ffc5ea" },
  people: {
    origin: [92, 7],
    wash: "#87e3ff",
    paper: "#c9b7ff",
    spark: "#3d167e",
    lilac: "#3e2871",
    ink: "#1b1438",
    muted: "#362a58",
    light: true,
  },
};
export const calendarColors = ["#dfdef6", "#bfa9ff", "#9771ef", "#6b3ecb", "#35117e"];
export const responseColors = ["#611347", "#aa325c", "#f68348"];
export function chapterStyle(kind: Chapter) {
  const {
    origin: [x, y],
    wash,
    paper,
    ink,
    muted,
    spark,
    lilac,
  } = chapterThemes[kind];
  return {
    "--origin": x + "% " + y + "%",
    "--wash": wash,
    "--paper": paper,
    "--ink": ink,
    "--muted": muted,
    "--spark": spark,
    "--lilac": lilac,
  } as CSSProperties;
}
