import { nowInfo } from '../../lib/util.mjs';

export const USAGE = '（无参数）                 输出当前本地时间 / UTC / 时区 / 周几';

export const HELP = `now — 报告当前时间信息，用来判断“今天”和周几。

用法：
  node .agents/scripts/main.mjs srs now [--workspace <目录>]

行为（只读）：
  不读取任何主题文件，直接返回运行机器的本地时间。

输出字段：
  now      带时区偏移的本地 ISO 时间
  utc      UTC ISO 时间
  tz       IANA 时区名
  weekday  英文周几
  date     本地日期 YYYY-MM-DD（即调度所用的“今天”）
  hour     本地小时
  minute   本地分钟`;

export function run() {
  return nowInfo();
}
