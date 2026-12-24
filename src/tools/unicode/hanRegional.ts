import coverage from "./fonts/han-regional/coverage.json";
import {findRange} from "./unicodeSearch";
import "./fonts/han-regional/index.css";

export const hanRegions = ["zh-Hans", "zh-Hant-TW", "zh-Hant-HK", "ja", "ko"] as const;
export type HanRegion = typeof hanRegions[number];

const ranges = coverage as [first: number, last: number, chunk: number][];

export const findHanRegionalRange = (point: number) => findRange(ranges, point);
